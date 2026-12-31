const prisma = require('../lib/prisma');
const payosService = require('../services/payos.service');

const safeNotify = (callback) => {
  try {
    const notificationService = require('../services/notification.service');
    Promise.resolve(callback(notificationService)).catch((err) => {
      console.error('⚠️ Push notification error:', err.message);
    });
  } catch {
    // Skip in isolated VM tests
  }
};

/**
 * Kiểm tra xem tất cả payments của session đã CONFIRMED chưa.
 * Nếu đã hoàn tất, tự động chuyển session sang COMPLETED.
 */
const checkAndCompleteSession = async (sessionId) => {
  const pendingCount = await prisma.payment.count({
    where: {
      sessionId,
      status: { not: 'CONFIRMED' },
    },
  });

  if (pendingCount === 0) {
    // A late payment confirmation must not reopen a cancelled session.
    const result = await prisma.session.updateMany({
      where: { id: sessionId, status: 'BOOKED' },
      data: { status: 'COMPLETED' },
    });
    return result.count > 0;
  }
  return false;
};

/**
 * GET /api/payments/session/:sessionId
 * Lấy danh sách payments của một session
 */
const getSessionPayments = async (req, res, next) => {
  try {
    const { sessionId } = req.params;

    const session = await prisma.session.findUnique({
      where: { id: sessionId },
      select: {
        id: true,
        title: true,
        totalCost: true,
        status: true,
        payer: {
          select: { id: true, displayName: true, bankInfo: true, phone: true, avatar: true },
        },
      },
    });

    if (!session) {
      return res.status(404).json({ error: 'Session not found' });
    }

    const payments = await prisma.payment.findMany({
      where: { sessionId },
      include: {
        user: {
          select: { id: true, displayName: true, avatar: true },
        },
      },
      orderBy: { status: 'asc' },
    });

    // Tự động đối soát với PayOS cho các khoản PENDING đã tạo orderCode (phòng trường hợp Webhook bị trễ hoặc user tắt modal)
    const pendingWithOrderCode = payments.filter(p => p.status === 'PENDING' && p.orderCode);
    if (pendingWithOrderCode.length > 0) {
      let anyConfirmed = false;
      await Promise.all(
        pendingWithOrderCode.map(async (p) => {
          try {
            const info = await payosService.getPaymentLinkInformation(Number(p.orderCode));
            if (info && info.status === 'PAID') {
              await prisma.payment.update({
                where: { id: p.id },
                data: {
                  status: 'CONFIRMED',
                  paidAt: p.paidAt || new Date(),
                  confirmedAt: new Date(),
                },
              });
              p.status = 'CONFIRMED';
              p.confirmedAt = new Date();
              anyConfirmed = true;
              safeNotify((svc) => svc.notifyPaymentConfirmed({
                payment: p,
                sessionTitle: session.title,
              }));
            }
          } catch (checkErr) {
            // Không làm gián đoạn API nếu PayOS gặp lỗi kết nối tạm thời
          }
        })
      );

      if (anyConfirmed) {
        await checkAndCompleteSession(sessionId);
      }
    }

    const summary = {
      totalCost: session.totalCost,
      pending: payments.filter(p => p.status === 'PENDING').length,
      paid: payments.filter(p => p.status === 'PAID').length,
      confirmed: payments.filter(p => p.status === 'CONFIRMED').length,
      total: payments.length,
    };

    res.json({ session, payments, summary });
  } catch (error) {
    next(error);
  }
};

/**
 * PUT /api/payments/:id/mark-paid
 * User đánh dấu đã chuyển tiền
 */
const markAsPaid = async (req, res, next) => {
  try {
    const { id } = req.params;

    const payment = await prisma.payment.findUnique({
      where: { id },
      include: {
        session: {
          select: { payerId: true, title: true },
        },
      },
    });

    if (!payment) {
      return res.status(404).json({ error: 'Payment not found' });
    }

    // Chỉ user sở hữu payment mới được đánh dấu đã chuyển
    if (payment.userId !== req.user.id) {
      return res.status(403).json({ error: 'You can only mark your own payment' });
    }

    const updated = await prisma.payment.update({
      where: { id },
      data: {
        status: 'PAID',
        paidAt: new Date(),
      },
    });

    safeNotify((svc) => svc.notifyPaymentMarkedPaid({
      payment: updated,
      payerId: payment.session?.payerId,
      senderName: req.user?.displayName,
      sessionTitle: payment.session?.title,
    }));

    res.json({ message: 'Payment marked as paid', payment: updated });
  } catch (error) {
    next(error);
  }
};

/**
 * PUT /api/payments/:id/confirm
 * Người thanh toán (payer) hoặc Admin xác nhận đã nhận tiền
 */
const confirmPayment = async (req, res, next) => {
  try {
    const { id } = req.params;

    const payment = await prisma.payment.findUnique({
      where: { id },
      include: {
        session: {
          select: { payerId: true, title: true },
        },
      },
    });

    if (!payment) {
      return res.status(404).json({ error: 'Payment not found' });
    }

    // Chỉ payer của session hoặc admin mới confirm được
    const isPayer = payment.session.payerId === req.user.id;
    const isAdmin = req.user.role === 'ADMIN';

    if (!isPayer && !isAdmin) {
      return res.status(403).json({ error: 'Only the payer or admin can confirm payments' });
    }

    const updated = await prisma.payment.update({
      where: { id },
      data: {
        status: 'CONFIRMED',
        confirmedAt: new Date(),
      },
    });

    const sessionCompleted = await checkAndCompleteSession(payment.sessionId);

    safeNotify((svc) => svc.notifyPaymentConfirmed({
      payment: updated,
      sessionTitle: payment.session?.title,
    }));

    res.json({
      message: sessionCompleted
        ? 'Payment confirmed! All payments completed - session marked as COMPLETED'
        : 'Payment confirmed',
      payment: updated,
      sessionCompleted,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/payments/:id/payos-link
 * Tạo link và mã VietQR thanh toán PayOS cho payment
 */
const createPayOSLink = async (req, res, next) => {
  try {
    const { id } = req.params;

    const payment = await prisma.payment.findUnique({
      where: { id },
      include: {
        user: { select: { id: true, displayName: true } },
        session: { select: { id: true, title: true, playDate: true } },
      },
    });

    if (!payment) {
      return res.status(404).json({ error: 'Không tìm thấy khoản thanh toán' });
    }

    // Chỉ user sở hữu payment hoặc Admin mới được tạo link
    if (payment.userId !== req.user.id && req.user.role !== 'ADMIN') {
      return res.status(403).json({ error: 'Bạn không có quyền thanh toán cho khoản này' });
    }

    if (payment.status === 'CONFIRMED') {
      return res.status(400).json({ error: 'Khoản thanh toán này đã được xác nhận hoàn tất' });
    }

    const clientUrl = (process.env.CLIENT_URL || 'http://localhost:5173').split(',')[0].trim();
    const returnUrl = `${clientUrl}/sessions/${payment.sessionId}?payment_status=success`;
    const cancelUrl = `${clientUrl}/sessions/${payment.sessionId}?payment_status=cancelled`;

    // Nếu đã có orderCode trước đó, kiểm tra xem khoản thanh toán đã hoàn tất hoặc có thể tái sử dụng không
    if (payment.orderCode) {
      try {
        const existingInfo = await payosService.getPaymentLinkInformation(Number(payment.orderCode));
        if (existingInfo) {
          if (existingInfo.status === 'PAID') {
            // Đã trả tiền rồi -> cập nhật CONFIRMED ngay
            const updated = await prisma.payment.update({
              where: { id },
              data: {
                status: 'CONFIRMED',
                confirmedAt: new Date(),
              },
            });
            await checkAndCompleteSession(payment.sessionId);
            safeNotify((svc) => svc.notifyPaymentConfirmed({
              payment: updated,
              sessionTitle: payment.session?.title,
            }));
            return res.json({
              status: 'CONFIRMED',
              message: 'Khoản thanh toán đã hoàn tất!',
              payment: updated,
            });
          }

          // Nếu đơn hàng đang PENDING và trong DB ĐÃ LƯU thông tin tài khoản + QR:
          // Tái sử dụng thông tin từ DB, KHÔNG gọi API tạo link mới (chống spam/DDoS & không tạo rác đơn hàng)
          if (existingInfo.status === 'PENDING' && payment.accountNumber) {
            return res.json({
              payment,
              orderCode: Number(payment.orderCode),
              checkoutUrl: payment.checkoutUrl,
              qrCode: payment.qrCode,
              amount: Number(payment.amount),
              description: payment.description || `CSE ${payment.user?.displayName || 'Tien san'}`,
              accountName: payment.accountName,
              accountNumber: payment.accountNumber,
              bin: payment.bin,
            });
          }

          // Nếu đơn hàng cũ đang PENDING nhưng thiếu thông tin (dữ liệu cũ tạo trước khi migrate),
          // hủy link cũ trên PayOS để tạo link mới và lưu vào DB
          if (existingInfo.status === 'PENDING') {
            await payosService.cancelPaymentLink(Number(payment.orderCode), 'Tạo mã thanh toán mới');
          }
        }
      } catch (checkErr) {
        console.warn('Could not verify or reuse existing PayOS link, creating fresh link:', checkErr.message);
      }
    }

    // Tạo orderCode mới duy nhất
    const newOrderCode = payosService.generateOrderCode();
    const description = `CSE ${payment.user?.displayName || 'Tien san'}`;

    const linkResponse = await payosService.createPaymentLink({
      orderCode: newOrderCode,
      amount: Number(payment.amount),
      description,
      returnUrl,
      cancelUrl,
    });

    // Cập nhật payment trong DB (lưu toàn bộ thông tin thanh toán để tái sử dụng)
    const updatedPayment = await prisma.payment.update({
      where: { id },
      data: {
        orderCode: BigInt(newOrderCode),
        checkoutUrl: linkResponse.checkoutUrl,
        paymentLinkId: linkResponse.paymentLinkId,
        accountNumber: linkResponse.accountNumber,
        accountName: linkResponse.accountName,
        bin: linkResponse.bin,
        qrCode: linkResponse.qrCode,
        description: linkResponse.description,
      },
    });

    res.json({
      payment: updatedPayment,
      orderCode: newOrderCode,
      checkoutUrl: linkResponse.checkoutUrl,
      qrCode: linkResponse.qrCode,
      amount: linkResponse.amount,
      description: linkResponse.description,
      accountName: linkResponse.accountName,
      accountNumber: linkResponse.accountNumber,
      bin: linkResponse.bin,
    });
  } catch (error) {
    console.error('Create PayOS Link error:', error);
    res.status(400).json({ error: error.message || 'Không thể tạo link thanh toán PayOS' });
  }
};

/**
 * POST /api/payments/payos-webhook
 * Nhận Webhook từ PayOS khi có giao dịch chuyển khoản thành công
 * (Route này PUBLIC, không có JWT middleware, xác thực bằng checksum signature của PayOS)
 */
const handlePayOSWebhook = async (req, res) => {
  try {
    const webhookBody = req.body;

    // Xác thực chữ ký Webhook
    let webhookData;
    try {
      webhookData = await payosService.verifyWebhookData(webhookBody);
    } catch (verifyErr) {
      console.error('❌ PayOS Webhook Signature Verification Failed:', verifyErr.message);
      return res.status(400).json({ error: 'Chữ ký webhook không hợp lệ' });
    }

    console.log('🔔 PayOS Webhook received:', {
      orderCode: webhookData.orderCode,
      amount: webhookData.amount,
      code: webhookData.code,
      desc: webhookData.desc,
    });

    // code === '00' là giao dịch thành công
    if (webhookData.code === '00') {
      const orderCodeNum = Number(webhookData.orderCode);

      const payment = await prisma.payment.findFirst({
        where: {
          OR: [
            ...(orderCodeNum ? [{ orderCode: BigInt(orderCodeNum) }] : []),
            ...(webhookData.paymentLinkId ? [{ paymentLinkId: String(webhookData.paymentLinkId) }] : []),
          ],
        },
        include: {
          session: { select: { title: true } },
        },
      });

      if (!payment) {
        console.warn(`⚠️ Payment with orderCode ${orderCodeNum} not found in database.`);
        // Vẫn trả về 200 để PayOS không retry liên tục
        return res.json({ success: true, message: 'Order code not found' });
      }

      if (payment.status !== 'CONFIRMED') {
        await prisma.payment.update({
          where: { id: payment.id },
          data: {
            status: 'CONFIRMED',
            paidAt: payment.paidAt || new Date(),
            confirmedAt: new Date(),
          },
        });

        console.log(`✅ Payment ${payment.id} auto-CONFIRMED via PayOS Webhook!`);

        // Kiểm tra xem tất cả payments của session đã xong chưa
        const sessionCompleted = await checkAndCompleteSession(payment.sessionId);
        if (sessionCompleted) {
          console.log(`🎉 Session ${payment.sessionId} COMPLETED! All members have paid.`);
        }

        safeNotify((svc) => svc.notifyPaymentConfirmed({
          payment,
          sessionTitle: payment.session?.title,
        }));
      }
    }

    return res.json({ success: true, message: 'Webhook processed' });
  } catch (error) {
    console.error('PayOS Webhook Handler Error:', error);
    // Trả về 200 để PayOS ghi nhận đã nhận request
    return res.status(200).json({ success: false, error: error.message });
  }
};

/**
 * GET /api/payments/:id/payos-status
 * Cho phép Client polling kiểm tra trạng thái thanh toán PayOS theo thời gian thực
 */
const checkPayOSStatus = async (req, res, next) => {
  try {
    const { id } = req.params;

    const payment = await prisma.payment.findUnique({
      where: { id },
      include: {
        user: { select: { id: true, displayName: true } },
        session: { select: { title: true } },
      },
    });

    if (!payment) {
      return res.status(404).json({ error: 'Không tìm thấy khoản thanh toán' });
    }

    // Nếu đã CONFIRMED trong DB
    if (payment.status === 'CONFIRMED') {
      return res.json({
        status: 'CONFIRMED',
        payment,
        isPaid: true,
      });
    }

    // Nếu có orderCode, kiểm tra trực tiếp với PayOS API
    if (payment.orderCode) {
      try {
        const info = await payosService.getPaymentLinkInformation(Number(payment.orderCode));
        if (info && info.status === 'PAID') {
          const updated = await prisma.payment.update({
            where: { id },
            data: {
              status: 'CONFIRMED',
              paidAt: payment.paidAt || new Date(),
              confirmedAt: new Date(),
            },
          });

          await checkAndCompleteSession(payment.sessionId);

          safeNotify((svc) => svc.notifyPaymentConfirmed({
            payment: updated,
            sessionTitle: payment.session?.title,
          }));

          return res.json({
            status: 'CONFIRMED',
            payment: updated,
            isPaid: true,
          });
        }

        return res.json({
          status: payment.status,
          payosStatus: info.status,
          payment,
          isPaid: false,
        });
      } catch (err) {
        console.warn('PayOS check status error:', err.message);
      }
    }

    res.json({
      status: payment.status,
      payment,
      isPaid: payment.status === 'CONFIRMED',
    });
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/payments/payos-confirm-webhook
 * Đăng ký / Xác thực Webhook URL với PayOS
 */
const confirmPayOSWebhook = async (req, res, next) => {
  try {
    if (req.user.role !== 'ADMIN') {
      return res.status(403).json({ error: 'Chỉ Admin mới có quyền cấu hình Webhook' });
    }

    const defaultBackendUrl = process.env.BACKEND_URL || 'https://cse-punchdad-api.onrender.com';
    const targetWebhookUrl = req.body?.webhookUrl || `${defaultBackendUrl}/api/payments/payos-webhook`;

    const result = await payosService.confirmWebhook(targetWebhookUrl);
    res.json({ message: 'Đăng ký Webhook với PayOS thành công', result, webhookUrl: targetWebhookUrl });
  } catch (error) {
    console.error('Confirm PayOS Webhook Error:', error);
    res.status(400).json({ error: error.message || 'Không thể đăng ký Webhook với PayOS' });
  }
};

const PAYABLE_SESSION_STATUSES = ['BOOKED', 'COMPLETED'];
const REMINDER_COOLDOWN_MS = 60 * 60 * 1000; // 60 phút chống spam nhắc nợ
const MAX_SYNC_PAYOS_BATCH = 20;

const toAmountInt = (value) => {
  const num = Number(value || 0);
  return Number.isFinite(num) ? Math.round(num) : 0;
};

const serializePayment = (payment) => ({
  id: payment.id,
  amount: toAmountInt(payment.amount),
  status: payment.status,
  orderCode: payment.orderCode != null ? Number(payment.orderCode) : null,
  checkoutUrl: payment.checkoutUrl || null,
  description: payment.description || null,
  paidAt: payment.paidAt || null,
  confirmedAt: payment.confirmedAt || null,
  sessionId: payment.sessionId,
  userId: payment.userId,
  ...(payment.user ? { user: payment.user } : {}),
  ...(payment.session ? {
    session: {
      id: payment.session.id,
      title: payment.session.title,
      playDate: payment.session.playDate,
      startTime: payment.session.startTime,
      endTime: payment.session.endTime,
      location: payment.session.location,
      status: payment.session.status,
      totalCost: payment.session.totalCost != null ? toAmountInt(payment.session.totalCost) : null,
      splitCount: payment.session.splitCount ?? null,
      payerId: payment.session.payerId || payment.session.payer?.id || null,
      ...(payment.session.payer ? { payer: payment.session.payer } : {}),
    },
  } : {}),
});

const computeGuestPerPerson = (session) => {
  const totalCost = toAmountInt(session.totalCost);
  if (totalCost <= 0) return 0;
  const splitBase = session.splitCount || session._count?.votes || session.payments?.length || 1;
  return splitBase > 0 ? Math.round(totalCost / splitBase) : 0;
};

const sortMyPayments = (payments) => {
  const statusRank = { PENDING: 0, PAID: 1, CONFIRMED: 2 };
  return [...payments].sort((a, b) => {
    const rankDiff = (statusRank[a.status] ?? 9) - (statusRank[b.status] ?? 9);
    if (rankDiff !== 0) return rankDiff;
    const timeA = new Date(a.session?.playDate || 0).getTime();
    const timeB = new Date(b.session?.playDate || 0).getTime();
    // PENDING: ưu tiên trận cũ nhất (nợ lâu nhất) lên trước; các trạng thái khác: mới nhất lên trước
    if (a.status === 'PENDING') return timeA - timeB;
    return timeB - timeA;
  });
};

const buildMyDashboardSection = (rawPayments) => {
  const serialized = sortMyPayments(rawPayments.map(serializePayment));
  const summary = {
    totalCount: serialized.length,
    pendingCount: 0,
    paidCount: 0,
    confirmedCount: 0,
    pendingAmount: 0,
    paidAmount: 0,
    confirmedAmount: 0,
  };

  for (const p of serialized) {
    if (p.status === 'PENDING') {
      summary.pendingCount += 1;
      summary.pendingAmount += p.amount;
    } else if (p.status === 'PAID') {
      summary.paidCount += 1;
      summary.paidAmount += p.amount;
    } else if (p.status === 'CONFIRMED') {
      summary.confirmedCount += 1;
      summary.confirmedAmount += p.amount;
    }
  }

  return {
    summary,
    payments: serialized,
  };
};

const buildManageDashboardSection = (rawSessions, roleScope) => {
  const relevantSessions = rawSessions.filter(
    (s) => (s.payments && s.payments.length > 0) || (s.guests && s.guests.length > 0)
  );

  const memberMap = new Map();
  const sessions = [];

  const summary = {
    totalSessions: relevantSessions.length,
    sessionsWithOutstanding: 0,
    totalExpectedAmount: 0,
    totalCollectedAmount: 0,
    totalOutstandingAmount: 0,
    totalPaymentsCount: 0,
    pendingPaymentsCount: 0,
    paidPaymentsCount: 0,
    confirmedPaymentsCount: 0,
    unpaidMembersCount: 0,
    awaitingConfirmMembersCount: 0,
    totalGuestsCount: 0,
    unpaidGuestsCount: 0,
    unpaidGuestsAmount: 0,
  };

  for (const s of relevantSessions) {
    const guestPerPerson = computeGuestPerPerson(s);
    const sessionMeta = {
      id: s.id,
      title: s.title,
      playDate: s.playDate,
      startTime: s.startTime,
      endTime: s.endTime,
      location: s.location,
      status: s.status,
      totalCost: s.totalCost != null ? toAmountInt(s.totalCost) : null,
      splitCount: s.splitCount ?? null,
      payerId: s.payerId || s.payer?.id || null,
      payer: s.payer || null,
    };

    const paymentSessionMeta = {
      ...sessionMeta,
      payer: sessionMeta.payer
        ? {
            id: sessionMeta.payer.id,
            displayName: sessionMeta.payer.displayName,
            bankInfo: sessionMeta.payer.bankInfo,
            phone: sessionMeta.payer.phone,
          }
        : null,
    };

    const sessionPayments = (s.payments || []).map((p) =>
      serializePayment({
        ...p,
        session: paymentSessionMeta,
      })
    );

    let sPendingCount = 0;
    let sPaidCount = 0;
    let sConfirmedCount = 0;
    let sExpectedAmount = 0;
    let sCollectedAmount = 0;
    let sOutstandingAmount = 0;

    for (const p of sessionPayments) {
      summary.totalPaymentsCount += 1;
      sExpectedAmount += p.amount;

      if (p.status === 'PENDING') {
        sPendingCount += 1;
        sOutstandingAmount += p.amount;
        summary.pendingPaymentsCount += 1;
      } else if (p.status === 'PAID') {
        sPaidCount += 1;
        sOutstandingAmount += p.amount;
        summary.paidPaymentsCount += 1;
      } else if (p.status === 'CONFIRMED') {
        sConfirmedCount += 1;
        sCollectedAmount += p.amount;
        summary.confirmedPaymentsCount += 1;
      }

      if (p.user?.id) {
        if (!memberMap.has(p.user.id)) {
          memberMap.set(p.user.id, {
            user: p.user,
            totalCount: 0,
            pendingCount: 0,
            paidCount: 0,
            confirmedCount: 0,
            pendingAmount: 0,
            paidAmount: 0,
            confirmedAmount: 0,
            oldestUnpaidDate: null,
            payments: [],
          });
        }
        const entry = memberMap.get(p.user.id);
        entry.totalCount += 1;
        const { avatar: _omitAvatar, ...slimUser } = p.user;
        entry.payments.push({ ...p, user: slimUser });
        if (p.status === 'PENDING') {
          entry.pendingCount += 1;
          entry.pendingAmount += p.amount;
          const playTime = new Date(s.playDate).getTime();
          if (
            Number.isFinite(playTime) &&
            (!entry.oldestUnpaidDate || playTime < new Date(entry.oldestUnpaidDate).getTime())
          ) {
            entry.oldestUnpaidDate = s.playDate;
          }
        } else if (p.status === 'PAID') {
          entry.paidCount += 1;
          entry.paidAmount += p.amount;
        } else if (p.status === 'CONFIRMED') {
          entry.confirmedCount += 1;
          entry.confirmedAmount += p.amount;
        }
      }
    }

    const sessionGuests = (s.guests || []).map((g) => ({
      id: g.id,
      sessionId: s.id,
      name: g.name,
      phone: g.phone || null,
      status: g.status,
      isPaid: Boolean(g.isPaid),
      amount: guestPerPerson,
    }));

    let guestPaidCount = 0;
    let guestUnpaidCount = 0;
    for (const g of sessionGuests) {
      summary.totalGuestsCount += 1;
      sExpectedAmount += g.amount;
      if (g.isPaid) {
        guestPaidCount += 1;
        sCollectedAmount += g.amount;
      } else {
        guestUnpaidCount += 1;
        sOutstandingAmount += g.amount;
        summary.unpaidGuestsCount += 1;
        summary.unpaidGuestsAmount += g.amount;
      }
    }

    summary.totalExpectedAmount += sExpectedAmount;
    summary.totalCollectedAmount += sCollectedAmount;
    summary.totalOutstandingAmount += sOutstandingAmount;

    if (sPendingCount > 0 || sPaidCount > 0 || guestUnpaidCount > 0) {
      summary.sessionsWithOutstanding += 1;
    }

    const statusOrder = { PENDING: 0, PAID: 1, CONFIRMED: 2 };
    sessionPayments.sort((a, b) => (statusOrder[a.status] ?? 9) - (statusOrder[b.status] ?? 9));

    sessions.push({
      ...sessionMeta,
      summary: {
        totalCount: sessionPayments.length,
        pendingCount: sPendingCount,
        paidCount: sPaidCount,
        confirmedCount: sConfirmedCount,
        expectedAmount: sExpectedAmount,
        collectedAmount: sCollectedAmount,
        outstandingAmount: sOutstandingAmount,
        guestCount: sessionGuests.length,
        guestPaidCount,
        guestUnpaidCount,
        guestPerPerson,
      },
      payments: sessionPayments,
      guests: sessionGuests,
    });
  }

  const members = [...memberMap.values()].map((entry) => ({
    ...entry,
    payments: sortMyPayments(entry.payments),
  }));

  members.sort((a, b) => {
    if (b.pendingAmount !== a.pendingAmount) return b.pendingAmount - a.pendingAmount;
    if (b.paidAmount !== a.paidAmount) return b.paidAmount - a.paidAmount;
    const oldA = a.oldestUnpaidDate ? new Date(a.oldestUnpaidDate).getTime() : Number.MAX_SAFE_INTEGER;
    const oldB = b.oldestUnpaidDate ? new Date(b.oldestUnpaidDate).getTime() : Number.MAX_SAFE_INTEGER;
    if (oldA !== oldB) return oldA - oldB;
    return (a.user?.displayName || '').localeCompare(b.user?.displayName || '', 'vi');
  });

  summary.unpaidMembersCount = members.filter((m) => m.pendingCount > 0).length;
  summary.awaitingConfirmMembersCount = members.filter((m) => m.paidCount > 0).length;

  sessions.sort((a, b) => {
    const aHasOpen = a.summary.pendingCount + a.summary.paidCount + a.summary.guestUnpaidCount > 0 ? 1 : 0;
    const bHasOpen = b.summary.pendingCount + b.summary.paidCount + b.summary.guestUnpaidCount > 0 ? 1 : 0;
    if (bHasOpen !== aHasOpen) return bHasOpen - aHasOpen;
    return new Date(b.playDate).getTime() - new Date(a.playDate).getTime();
  });

  return {
    roleScope,
    summary,
    members,
    sessions,
  };
};

/**
 * GET /api/payments/my-summary
 * Tóm tắt nhanh các khoản chưa thanh toán của user hiện tại (và số khoản cần duyệt cho Admin/Payer)
 */
const getMyPaymentSummary = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const isAdmin = req.user.role === 'ADMIN';

    const myOpenPayments = await prisma.payment.findMany({
      where: {
        userId,
        status: { in: ['PENDING', 'PAID'] },
        session: { status: { in: PAYABLE_SESSION_STATUSES } },
      },
      include: {
        session: {
          select: {
            id: true,
            title: true,
            playDate: true,
            startTime: true,
            endTime: true,
            location: true,
            status: true,
            payerId: true,
            payer: {
              select: { id: true, displayName: true },
            },
          },
        },
      },
      orderBy: { session: { playDate: 'asc' } },
    });

    let pendingCount = 0;
    let pendingAmount = 0;
    let paidCount = 0;
    let nextPending = null;

    for (const p of myOpenPayments) {
      if (p.status === 'PENDING') {
        pendingCount += 1;
        pendingAmount += toAmountInt(p.amount);
        if (!nextPending) {
          nextPending = serializePayment(p);
        }
      } else if (p.status === 'PAID') {
        paidCount += 1;
      }
    }

    let canManage = isAdmin;
    let roleScope = isAdmin ? 'ADMIN' : null;
    let managePendingCount = 0;
    let manageAwaitingConfirmCount = 0;
    let manageUnpaidGuestsCount = 0;

    if (!isAdmin) {
      const payerSessionsCount = await prisma.session.count({
        where: {
          payerId: userId,
          status: { in: PAYABLE_SESSION_STATUSES },
        },
      });
      if (payerSessionsCount > 0) {
        canManage = true;
        roleScope = 'PAYER';
      }
    }

    if (canManage) {
      const sessionFilter = {
        status: { in: PAYABLE_SESSION_STATUSES },
        ...(isAdmin ? {} : { payerId: userId }),
      };

      const [pendingCnt, paidCnt, unpaidGuestCnt] = await Promise.all([
        prisma.payment.count({
          where: { status: 'PENDING', session: sessionFilter },
        }),
        prisma.payment.count({
          where: { status: 'PAID', session: sessionFilter },
        }),
        prisma.guestPlayer.count({
          where: { isPaid: false, session: sessionFilter },
        }),
      ]);

      managePendingCount = pendingCnt;
      manageAwaitingConfirmCount = paidCnt;
      manageUnpaidGuestsCount = unpaidGuestCnt;
    }

    res.json({
      pendingCount,
      pendingAmount,
      paidCount,
      canManage,
      roleScope,
      managePendingCount,
      manageAwaitingConfirmCount,
      manageUnpaidGuestsCount,
      nextPending,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/payments/dashboard
 * Dữ liệu đầy đủ cho trang Payment Dashboard (góc nhìn cá nhân + góc nhìn quản lý cho Admin/Payer)
 */
const getPaymentDashboard = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const isAdmin = req.user.role === 'ADMIN';
    const scope = String(req.query?.scope || 'all').toLowerCase();

    const myRawPayments = await prisma.payment.findMany({
      where: {
        userId,
        session: { status: { in: PAYABLE_SESSION_STATUSES } },
      },
      include: {
        session: {
          select: {
            id: true,
            title: true,
            playDate: true,
            startTime: true,
            endTime: true,
            location: true,
            status: true,
            totalCost: true,
            splitCount: true,
            payerId: true,
            payer: {
              select: { id: true, displayName: true, bankInfo: true, phone: true, avatar: true },
            },
          },
        },
      },
      orderBy: { session: { playDate: 'desc' } },
    });

    const my = buildMyDashboardSection(myRawPayments);

    let manage = null;
    let canManage = isAdmin;
    let roleScope = isAdmin ? 'ADMIN' : null;

    if (scope !== 'my') {
      const manageSessions = await prisma.session.findMany({
        where: {
          status: { in: PAYABLE_SESSION_STATUSES },
          ...(isAdmin ? {} : { payerId: userId }),
        },
        include: {
          payer: {
            select: { id: true, displayName: true, bankInfo: true, phone: true, avatar: true },
          },
          payments: {
            include: {
              user: {
                select: { id: true, displayName: true, username: true, avatar: true, phone: true },
              },
            },
          },
          guests: {
            select: {
              id: true,
              name: true,
              phone: true,
              status: true,
              isPaid: true,
            },
            orderBy: { addedAt: 'asc' },
          },
          _count: {
            select: {
              votes: { where: { status: 'JOIN' } },
            },
          },
        },
        orderBy: { playDate: 'desc' },
      });

      if (isAdmin || manageSessions.length > 0) {
        canManage = true;
        roleScope = isAdmin ? 'ADMIN' : 'PAYER';
        manage = buildManageDashboardSection(manageSessions, roleScope);
      }
    }

    res.json({
      canManage,
      roleScope,
      my,
      manage,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/payments/remind
 * Admin hoặc Payer gửi thông báo nhắc đóng tiền cho các thành viên chưa thanh toán (có chống spam 60 phút)
 */
const remindUnpaidPayments = async (req, res, next) => {
  try {
    const actorId = req.user.id;
    const isAdmin = req.user.role === 'ADMIN';
    const { userId, sessionId, paymentIds } = req.body || {};

    if (!isAdmin) {
      const payerSessionCount = await prisma.session.count({
        where: {
          payerId: actorId,
          status: { in: PAYABLE_SESSION_STATUSES },
          ...(sessionId ? { id: sessionId } : {}),
        },
      });
      if (payerSessionCount === 0) {
        return res.status(403).json({
          error: 'Chỉ Admin hoặc người ứng tiền của trận mới có quyền gửi nhắc thanh toán',
        });
      }
    }

    const where = {
      status: 'PENDING',
      session: {
        status: { in: PAYABLE_SESSION_STATUSES },
        ...(isAdmin ? {} : { payerId: actorId }),
      },
      ...(typeof userId === 'string' && userId.trim() ? { userId: userId.trim() } : {}),
      ...(typeof sessionId === 'string' && sessionId.trim() ? { sessionId: sessionId.trim() } : {}),
      ...(Array.isArray(paymentIds) && paymentIds.length > 0
        ? { id: { in: paymentIds.filter((id) => typeof id === 'string' && id.trim()) } }
        : {}),
    };

    const pendingPayments = await prisma.payment.findMany({
      where,
      include: {
        user: { select: { id: true, displayName: true } },
        session: { select: { id: true, title: true, playDate: true, payerId: true } },
      },
      orderBy: { session: { playDate: 'asc' } },
    });

    if (pendingPayments.length === 0) {
      return res.json({
        message: 'Không có khoản chưa thanh toán nào phù hợp để gửi nhắc nhở.',
        remindedCount: 0,
        skippedCooldownCount: 0,
        targetUsersCount: 0,
        totalPaymentsCount: 0,
      });
    }

    const paymentsByUser = new Map();
    for (const p of pendingPayments) {
      if (!p.userId) continue;
      if (!paymentsByUser.has(p.userId)) {
        paymentsByUser.set(p.userId, []);
      }
      paymentsByUser.get(p.userId).push(p);
    }

    const targetUserIds = [...paymentsByUser.keys()];
    const cooldownCutoff = new Date(Date.now() - REMINDER_COOLDOWN_MS);
    const recentReminders = typeof prisma.notification?.findMany === 'function'
      ? await prisma.notification.findMany({
          where: {
            userId: { in: targetUserIds },
            type: 'PAYMENT_REMINDER',
            createdAt: { gte: cooldownCutoff },
          },
          select: { userId: true },
        })
      : [];

    const recentlyRemindedSet = new Set(recentReminders.map((item) => item.userId));
    const usersToRemind = targetUserIds.filter((uid) => !recentlyRemindedSet.has(uid));
    const skippedCooldownCount = targetUserIds.length - usersToRemind.length;

    let remindedCount = 0;
    if (usersToRemind.length > 0) {
      let notificationService;
      try {
        notificationService = require('../services/notification.service');
      } catch {
        notificationService = null;
      }

      if (notificationService?.notifyPaymentReminder) {
        await Promise.all(
          usersToRemind.map(async (uid) => {
            try {
              await notificationService.notifyPaymentReminder({
                userId: uid,
                payments: paymentsByUser.get(uid),
                senderName: req.user?.displayName || null,
              });
              remindedCount += 1;
            } catch (err) {
              console.error(`⚠️ Payment reminder failed for user ${uid}:`, err.message);
            }
          })
        );
      }
    }

    let message;
    if (remindedCount === 0 && skippedCooldownCount > 0) {
      message = `Các thành viên này vừa được nhắc đóng tiền trong 60 phút gần đây (${skippedCooldownCount} người tạm bỏ qua để tránh spam).`;
    } else if (skippedCooldownCount > 0) {
      message = `Đã gửi nhắc thanh toán cho ${remindedCount} thành viên (${skippedCooldownCount} người vừa được nhắc gần đây nên tạm bỏ qua).`;
    } else {
      message = `Đã gửi nhắc thanh toán cho ${remindedCount} thành viên!`;
    }

    res.json({
      message,
      remindedCount,
      skippedCooldownCount,
      targetUsersCount: targetUserIds.length,
      totalPaymentsCount: pendingPayments.length,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/payments/sync-payos
 * Đồng bộ trạng thái thanh toán PayOS thủ công cho các khoản PENDING đã có orderCode
 */
const syncPayOSPayments = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const isAdmin = req.user.role === 'ADMIN';
    const scope = String(req.body?.scope || 'my').toLowerCase();

    let where = {
      status: 'PENDING',
      orderCode: { not: null },
      session: { status: { in: PAYABLE_SESSION_STATUSES } },
    };

    if (scope === 'manage') {
      if (!isAdmin) {
        const payerCount = await prisma.session.count({
          where: { payerId: userId, status: { in: PAYABLE_SESSION_STATUSES } },
        });
        if (payerCount === 0) {
          return res.status(403).json({
            error: 'Bạn không có quyền đồng bộ PayOS cho phạm vi quản lý',
          });
        }
        where.session = { status: { in: PAYABLE_SESSION_STATUSES }, payerId: userId };
      }
    } else {
      where.userId = userId;
    }

    const candidates = await prisma.payment.findMany({
      where,
      include: {
        session: { select: { id: true, title: true } },
      },
      orderBy: { session: { playDate: 'desc' } },
      take: MAX_SYNC_PAYOS_BATCH,
    });

    if (candidates.length === 0) {
      return res.json({
        message: 'Không có giao dịch PayOS đang chờ nào cần đồng bộ.',
        checkedCount: 0,
        confirmedCount: 0,
        completedSessionIds: [],
      });
    }

    let confirmedCount = 0;
    const touchedSessionIds = new Set();

    // Kiểm tra theo từng cụm 5 request để tránh quá tải PayOS API
    const CHUNK_SIZE = 5;
    for (let i = 0; i < candidates.length; i += CHUNK_SIZE) {
      const chunk = candidates.slice(i, i + CHUNK_SIZE);
      await Promise.all(
        chunk.map(async (p) => {
          try {
            const info = await payosService.getPaymentLinkInformation(Number(p.orderCode));
            if (info && info.status === 'PAID') {
              const updated = await prisma.payment.update({
                where: { id: p.id },
                data: {
                  status: 'CONFIRMED',
                  paidAt: p.paidAt || new Date(),
                  confirmedAt: new Date(),
                },
              });
              confirmedCount += 1;
              touchedSessionIds.add(p.sessionId);
              safeNotify((svc) => svc.notifyPaymentConfirmed({
                payment: updated,
                sessionTitle: p.session?.title,
              }));
            }
          } catch {
            // Bỏ qua lỗi kết nối đơn lẻ để không chặn các giao dịch khác
          }
        })
      );
    }

    const completedSessionIds = [];
    for (const sid of touchedSessionIds) {
      const completed = await checkAndCompleteSession(sid);
      if (completed) completedSessionIds.push(sid);
    }

    res.json({
      message: confirmedCount > 0
        ? `Đã đồng bộ PayOS: xác nhận thành công ${confirmedCount}/${candidates.length} giao dịch!`
        : `Đã kiểm tra ${candidates.length} giao dịch PayOS, chưa có giao dịch mới hoàn tất.`,
      checkedCount: candidates.length,
      confirmedCount,
      completedSessionIds,
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getMyPaymentSummary,
  getPaymentDashboard,
  remindUnpaidPayments,
  syncPayOSPayments,
  getSessionPayments,
  markAsPaid,
  confirmPayment,
  createPayOSLink,
  handlePayOSWebhook,
  checkPayOSStatus,
  confirmPayOSWebhook,
};
