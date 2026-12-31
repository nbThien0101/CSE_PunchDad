const prisma = require('../lib/prisma');
const { validationResult } = require('express-validator');
const { balanceTeams, getSuggestedTeamCounts } = require('../services/team-balancer.service');
const { checkUnpaidPreviousPayment } = require('./vote.controller');

const stripAvatarsFromTeams = (teamsData) => {
  if (!teamsData || typeof teamsData !== 'object') return teamsData;
  const stripPlayer = (player) => {
    if (!player || typeof player !== 'object') return player;
    const { avatar, ...rest } = player;
    return rest;
  };
  return {
    ...teamsData,
    ...(Array.isArray(teamsData.teams)
      ? {
          teams: teamsData.teams.map((team) => ({
            ...team,
            ...(team?.goalkeeper ? { goalkeeper: stripPlayer(team.goalkeeper) } : {}),
            ...(Array.isArray(team?.players) ? { players: team.players.map(stripPlayer) } : {}),
          })),
        }
      : {}),
    ...(Array.isArray(teamsData.reserves)
      ? { reserves: teamsData.reserves.map(stripPlayer) }
      : {}),
  };
};

const hydrateAvatarsIntoTeams = (teamsData, votes = []) => {
  if (!teamsData || typeof teamsData !== 'object') return teamsData;
  const avatarByUserId = new Map();
  for (const vote of votes) {
    if (vote?.user?.id && vote.user.avatar) {
      avatarByUserId.set(vote.user.id, vote.user.avatar);
    }
  }
  const hydratePlayer = (player) => {
    if (!player || typeof player !== 'object') return player;
    const resolvedAvatar = avatarByUserId.get(player.userId) ?? player.avatar ?? null;
    return { ...player, avatar: resolvedAvatar };
  };
  return {
    ...teamsData,
    ...(Array.isArray(teamsData.teams)
      ? {
          teams: teamsData.teams.map((team) => ({
            ...team,
            ...(team?.goalkeeper ? { goalkeeper: hydratePlayer(team.goalkeeper) } : {}),
            ...(Array.isArray(team?.players) ? { players: team.players.map(hydratePlayer) } : {}),
          })),
        }
      : {}),
    ...(Array.isArray(teamsData.reserves)
      ? { reserves: teamsData.reserves.map(hydratePlayer) }
      : {}),
  };
};

const canViewPrivateSessionData = (user) =>
  Boolean(
    user &&
      user.role !== 'GUEST' &&
      user.membershipStatus !== 'PENDING' &&
      user.membershipStatus !== 'REJECTED',
  );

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

const normalizeTimeSlots = (timeSlots, fallbackStartTime, fallbackEndTime) => {
  const slots = Array.isArray(timeSlots) && timeSlots.length
    ? timeSlots
    : [{ startTime: fallbackStartTime, endTime: fallbackEndTime }];

  const normalized = slots.map(slot => ({
    ...(slot.id ? { id: String(slot.id).trim() } : {}),
    startTime: String(slot.startTime || '').trim(),
    endTime: String(slot.endTime || '').trim(),
  }));
  const validTime = /^([01]\d|2[0-3]):([0-5]\d)$/;
  const hasInvalid = normalized.some(slot => (
    !validTime.test(slot.startTime)
    || !validTime.test(slot.endTime)
    || slot.startTime >= slot.endTime
  ));
  const uniqueKeys = new Set(normalized.map(slot => `${slot.startTime}-${slot.endTime}`));

  if (hasInvalid || uniqueKeys.size !== normalized.length || normalized.length > 20) return null;
  return normalized;
};

/**
 * Đồng bộ các khung giờ của session mà không xóa mất vote của các khung giờ được giữ lại hoặc chỉnh sửa.
 */
const syncSessionTimeSlots = async (tx, sessionId, candidateSlots) => {
  const existingSlots = await tx.sessionTimeSlot.findMany({
    where: { sessionId },
    orderBy: [{ startTime: 'asc' }, { endTime: 'asc' }],
  });

  const matchedExistingIds = new Set();
  const slotsToUpdate = [];
  const slotsToCreate = [];

  // Kiểm tra xem request có truyền id của slot không
  const hasClientIds = candidateSlots.some(s => Boolean(s.id));

  if (hasClientIds) {
    // 1. Client có truyền id:
    // - Candidate có id hợp lệ -> cập nhật slot cũ (bảo toàn vote)
    // - Candidate không có id -> tạo mới slot được thêm
    // - Existing slot nào không nằm trong candidate -> xóa slot bị loại bỏ
    for (const candidate of candidateSlots) {
      if (candidate.id && existingSlots.some(e => e.id === candidate.id)) {
        matchedExistingIds.add(candidate.id);
        slotsToUpdate.push({
          id: candidate.id,
          startTime: candidate.startTime,
          endTime: candidate.endTime,
        });
      } else {
        slotsToCreate.push({
          startTime: candidate.startTime,
          endTime: candidate.endTime,
        });
      }
    }
  } else {
    // 2. Client không truyền id (payload cũ / 3rd party):
    // Ưu tiên 2.1: Khớp chính xác startTime và endTime nếu có
    const unmatchedCandidates = [];
    for (const candidate of candidateSlots) {
      const exactMatch = existingSlots.find(
        e => !matchedExistingIds.has(e.id) && e.startTime === candidate.startTime && e.endTime === candidate.endTime
      );
      if (exactMatch) {
        matchedExistingIds.add(exactMatch.id);
      } else {
        unmatchedCandidates.push(candidate);
      }
    }

    // Ưu tiên 2.2: Ghép 1-1 theo thứ tự cho các existing slot còn lại (đặc biệt khi 1 slot đổi giờ)
    const remainingExistingSlots = existingSlots.filter(e => !matchedExistingIds.has(e.id));
    for (let i = 0; i < unmatchedCandidates.length; i++) {
      const candidate = unmatchedCandidates[i];
      if (i < remainingExistingSlots.length) {
        const existing = remainingExistingSlots[i];
        matchedExistingIds.add(existing.id);
        slotsToUpdate.push({
          id: existing.id,
          startTime: candidate.startTime,
          endTime: candidate.endTime,
        });
      } else {
        slotsToCreate.push({
          startTime: candidate.startTime,
          endTime: candidate.endTime,
        });
      }
    }
  }

  // Bước 3: Xóa các existing slot không còn tồn tại trong danh sách mới
  const slotsToDelete = existingSlots.filter(e => !matchedExistingIds.has(e.id));
  if (slotsToDelete.length > 0) {
    await tx.sessionTimeSlot.deleteMany({
      where: { id: { in: slotsToDelete.map(s => s.id) } },
    });
  }

  // Bước 4: Cập nhật các slot đã ghép (chỉ update nếu startTime hoặc endTime thay đổi)
  for (const slot of slotsToUpdate) {
    const existing = existingSlots.find(e => e.id === slot.id);
    if (existing && (existing.startTime !== slot.startTime || existing.endTime !== slot.endTime)) {
      await tx.sessionTimeSlot.update({
        where: { id: slot.id },
        data: {
          startTime: slot.startTime,
          endTime: slot.endTime,
        },
      });
    }
  }

  // Bước 5: Tạo mới các slot bổ sung
  if (slotsToCreate.length > 0) {
    await tx.sessionTimeSlot.createMany({
      data: slotsToCreate.map(s => ({
        sessionId,
        startTime: s.startTime,
        endTime: s.endTime,
      })),
    });
  }
};

const isGoogleMapsUrl = (value) => {
  if (!value) return true;

  try {
    const url = new URL(value);
    const hostname = url.hostname.toLowerCase().replace(/^www\./, '');
    const isGoogleHost = hostname === 'google.com' || hostname.endsWith('.google.com');
    const isShortMapsUrl = hostname === 'maps.app.goo.gl'
      || (hostname === 'goo.gl' && url.pathname.startsWith('/maps'));
    const isGoogleMapsPath = url.pathname.startsWith('/maps') || hostname === 'maps.google.com';

    return url.protocol === 'https:'
      && (isShortMapsUrl || (isGoogleHost && isGoogleMapsPath));
  } catch {
    return false;
  }
};

// Members can propose additional slots while voting is open.
const addTimeSlot = async (req, res, next, dbClient = prisma) => {
  try {
    const slots = normalizeTimeSlots([req.body], '', '');
    if (!slots) {
      return res.status(400).json({ error: 'Khung giờ không hợp lệ. Giờ kết thúc phải sau giờ bắt đầu.' });
    }
    const result = await dbClient.$transaction(async tx => {
      const session = await tx.session.findUnique({
        where: { id: req.params.id },
        include: { timeSlots: true },
      });
      if (!session) return { code: 404, error: 'Không tìm thấy trận đấu' };
      if (!['VOTING', 'CONFIRMED'].includes(session.status) || session.isVoteLocked
        || (session.voteDeadline && new Date() > session.voteDeadline)) {
        return { code: 400, error: 'Bình chọn đã đóng, không thể thêm khung giờ' };
      }
      const existingSlots = session.timeSlots;
      const legacySlot = existingSlots.length === 0
        ? normalizeTimeSlots([], session.startTime, session.endTime)?.[0]
        : null;
      const allSlots = legacySlot ? [legacySlot] : existingSlots;
      if (allSlots.some(slot => slot.startTime === slots[0].startTime && slot.endTime === slots[0].endTime)) {
        return { code: 409, error: 'Khung giờ này đã có trong danh sách' };
      }
      if (allSlots.length >= 20) return { code: 400, error: 'Mỗi trận đấu có tối đa 20 khung giờ' };
      // Preserve registrations in sessions created before time-slot voting existed.
      if (legacySlot) {
        const original = await tx.sessionTimeSlot.create({ data: { sessionId: session.id, ...legacySlot } });
        const votes = await tx.vote.findMany({ where: { sessionId: session.id, status: 'JOIN' } });
        if (votes.length) {
          await tx.timeSlotVote.createMany({ data: votes.map(vote => ({ voteId: vote.id, timeSlotId: original.id })) });
        }
      }
      const timeSlot = await tx.sessionTimeSlot.create({ data: { sessionId: session.id, ...slots[0] } });
      return { timeSlot };
    }, { isolationLevel: 'Serializable' });
    if (result.error) return res.status(result.code).json({ error: result.error });
    return res.status(201).json({ message: 'Đã thêm khung giờ. Chọn giờ và bấm Tham gia để đăng ký.', timeSlot: result.timeSlot });
  } catch (error) {
    if (error.code === 'P2002') return res.status(409).json({ error: 'Khung giờ này đã có trong danh sách' });
    if (error.code === 'P2034') return res.status(409).json({ error: 'Danh sách khung giờ vừa thay đổi. Vui lòng thử lại.' });
    next(error);
  }
};

/**
 * GET /api/sessions
 * Lấy danh sách tất cả sessions
 */
const getSessions = async (req, res, next) => {
  try {
    const { status } = req.query;
    const includePrivate = canViewPrivateSessionData(req.user);

    const where = {};
    if (status) {
      where.status = status.toUpperCase();
    }

    const sessions = await prisma.session.findMany({
      where,
      select: {
        id: true,
        title: true,
        playDate: true,
        startTime: true,
        endTime: true,
        location: true,
        googleMapsUrl: true,
        minPlayers: true,
        maxPlayers: true,
        totalCost: true,
        splitCount: true,
        status: true,
        cancellationNote: true,
        voteDeadline: true,
        isVoteLocked: true,
        voteLockedAt: true,
        createdById: true,
        payerId: true,
        selectedTimeSlotId: true,
        createdAt: true,
        updatedAt: true,
        createdBy: {
          select: { id: true, displayName: true },
        },
        payer: {
          select: { id: true, displayName: true, bankInfo: includePrivate },
        },
        votes: {
          select: {
            id: true,
            status: true,
            votedAt: true,
            isCheckedIn: true,
            sessionId: true,
            userId: true,
            user: {
              select: { id: true, displayName: true },
            },
          },
        },
        timeSlots: {
          include: {
            _count: { select: { votes: { where: { vote: { status: 'JOIN' } } } } },
          },
          orderBy: [{ startTime: 'asc' }, { endTime: 'asc' }],
        },
        _count: {
          select: {
            votes: { where: { status: 'JOIN' } },
          },
        },
      },
      orderBy: { playDate: 'desc' },
    });

    res.json({ sessions });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/sessions/:id
 * Lấy chi tiết một session
 */
const getSession = async (req, res, next) => {
  try {
    const includePrivate = canViewPrivateSessionData(req.user);

    const session = await prisma.session.findUnique({
      where: { id: req.params.id },
      include: {
        createdBy: {
          select: { id: true, displayName: true, avatar: true },
        },
        payer: {
          select: {
            id: true,
            displayName: true,
            bankInfo: includePrivate,
            phone: includePrivate,
            avatar: true,
          },
        },
        votes: {
          include: {
            user: {
              select: { id: true, displayName: true, avatar: true, tier: true, isGoalkeeper: true },
            },
            timeSlotVotes: { select: { timeSlotId: true } },
          },
          orderBy: { votedAt: 'asc' },
        },
        timeSlots: {
          include: {
            votes: {
              where: { vote: { status: 'JOIN' } },
              include: {
                vote: {
                  include: {
                    user: { select: { id: true, displayName: true } },
                  },
                },
              },
            },
          },
          orderBy: [{ startTime: 'asc' }, { endTime: 'asc' }],
        },
        guests: {
          select: {
            id: true,
            sessionId: true,
            name: true,
            phone: includePrivate,
            tier: true,
            isGoalkeeper: true,
            status: true,
            isCheckedIn: true,
            checkedInAt: true,
            note: true,
            isPaid: includePrivate,
            addedAt: true,
          },
          orderBy: { addedAt: 'asc' },
        },
        absenceLogs: {
          include: {
            user: {
              select: { id: true, displayName: true, avatar: true },
            },
          },
          orderBy: { reportedAt: 'desc' },
        },
        ...(includePrivate
          ? {
              payments: {
                include: {
                  user: {
                    select: { id: true, displayName: true, avatar: true },
                  },
                },
              },
            }
          : {}),
      },
    });

    if (!session) {
      return res.status(404).json({ error: 'Session not found' });
    }

    // Kiểm tra xem user hiện tại có nợ tiền sân ở trận đấu trước không (chỉ áp dụng cho thành viên CLB)
    let unpaidPreviousPayment = null;
    if (includePrivate && req.user?.id) {
      unpaidPreviousPayment = await checkUnpaidPreviousPayment(req.user.id, session);
    }

    res.json({
      session: {
        ...session,
        teams: hydrateAvatarsIntoTeams(session.teams, session.votes),
        payments: includePrivate ? session.payments : [],
        unpaidPreviousPayment,
      },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/sessions
 * Admin tạo session mới
 */
const createSession = async (req, res, next) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const {
      title, playDate, startTime, endTime,
      location, googleMapsUrl, minPlayers, maxPlayers, voteDeadline, timeSlots,
    } = req.body;

    if (!isGoogleMapsUrl(googleMapsUrl)) {
      return res.status(400).json({ error: 'Vui lòng nhập link Google Maps hợp lệ' });
    }

    const normalizedTimeSlots = normalizeTimeSlots(timeSlots, startTime, endTime);
    if (!normalizedTimeSlots) {
      return res.status(400).json({ error: 'Danh sách khung giờ không hợp lệ hoặc bị trùng' });
    }

    const session = await prisma.session.create({
      data: {
        title,
        playDate: new Date(playDate),
        startTime: normalizedTimeSlots[0].startTime,
        endTime: normalizedTimeSlots[0].endTime,
        location,
        googleMapsUrl: googleMapsUrl || null,
        minPlayers: parseInt(minPlayers),
        maxPlayers: parseInt(maxPlayers),
        voteDeadline: voteDeadline ? new Date(voteDeadline) : null,
        createdById: req.user.id,
        timeSlots: {
          create: normalizedTimeSlots.map(s => ({ startTime: s.startTime, endTime: s.endTime })),
        },
      },
      include: {
        createdBy: {
          select: { id: true, displayName: true },
        },
        timeSlots: true,
      },
    });

    safeNotify((svc) => svc.notifySessionCreated(session, req.user?.id));

    res.status(201).json({ message: 'Session created', session });
  } catch (error) {
    next(error);
  }
};

/**
 * PUT /api/sessions/:id
 * Admin cập nhật session (đặt sân, chọn người thanh toán, v.v.)
 */
const updateSession = async (req, res, next, dbClient = prisma) => {
  try {
    const { id } = req.params;
    const updateData = {};
    let normalizedTimeSlots;
    const existingSession = await dbClient.session.findUnique({
      where: { id },
      select: { id: true, status: true, cancellationNote: true },
    });
    if (!existingSession) {
      return res.status(404).json({ error: 'Session not found' });
    }

    // Chỉ cho phép update các field hợp lệ
    const allowedFields = [
      'title', 'playDate', 'startTime', 'endTime',
      'location', 'googleMapsUrl', 'minPlayers', 'maxPlayers', 'totalCost',
      'payerId', 'status', 'voteDeadline', 'splitCount', 'cancellationNote',
    ];

    for (const field of allowedFields) {
      if (req.body[field] !== undefined) {
        if (field === 'playDate') {
          updateData[field] = new Date(req.body[field]);
        } else if (field === 'voteDeadline') {
          updateData[field] = req.body[field] ? new Date(req.body[field]) : null;
        } else if (field === 'minPlayers' || field === 'maxPlayers') {
          updateData[field] = parseInt(req.body[field]);
        } else if (field === 'totalCost') {
          updateData[field] = req.body[field] !== null && req.body[field] !== '' ? parseFloat(req.body[field]) : null;
        } else if (field === 'splitCount') {
          updateData[field] = req.body[field] !== null && req.body[field] !== '' ? parseInt(req.body[field]) : null;
        } else {
          updateData[field] = req.body[field];
        }
      }
    }

    if (updateData.cancellationNote !== undefined) {
      updateData.cancellationNote = updateData.cancellationNote === null
        ? null
        : String(updateData.cancellationNote).trim() || null;
      if (updateData.cancellationNote?.length > 500) {
        return res.status(400).json({ error: 'Ghi chú hủy trận tối đa 500 ký tự' });
      }
    }

    const resultingStatus = updateData.status || existingSession.status;
    const resultingCancellationNote = updateData.cancellationNote !== undefined
      ? updateData.cancellationNote
      : existingSession.cancellationNote;
    if (resultingStatus === 'CANCELLED' && !resultingCancellationNote) {
      return res.status(400).json({ error: 'Vui lòng nhập lý do hủy trận đấu' });
    }

    if (updateData.status && updateData.status !== 'CANCELLED') {
      updateData.cancellationNote = null;
    }

    if (!isGoogleMapsUrl(updateData.googleMapsUrl)) {
      return res.status(400).json({ error: 'Vui lòng nhập link Google Maps hợp lệ' });
    }


    if (req.body.timeSlots !== undefined) {
      const candidateTimeSlots = normalizeTimeSlots(req.body.timeSlots, req.body.startTime, req.body.endTime);
      if (!candidateTimeSlots) {
        return res.status(400).json({ error: 'Danh sách khung giờ không hợp lệ hoặc bị trùng' });
      }
      const existingTimeSlots = await dbClient.sessionTimeSlot.findMany({
        where: { sessionId: id },
        select: { id: true, startTime: true, endTime: true },
        orderBy: [{ startTime: 'asc' }, { endTime: 'asc' }],
      });
      const slotKey = slots => slots
        .map(slot => `${slot.startTime}-${slot.endTime}`)
        .sort()
        .join('|');
      if (slotKey(candidateTimeSlots) !== slotKey(existingTimeSlots)) {
        normalizedTimeSlots = candidateTimeSlots;
        if (['BOOKED', 'COMPLETED'].includes(existingSession.status)
          || ['BOOKED', 'COMPLETED'].includes(updateData.status)) {
          return res.status(400).json({ error: 'Không thể thay đổi các khung giờ sau khi đã chốt sân' });
        }
        updateData.startTime = normalizedTimeSlots[0].startTime;
        updateData.endTime = normalizedTimeSlots[0].endTime;
      } else {
        delete updateData.startTime;
        delete updateData.endTime;
      }
    }

    if (updateData.status === 'BOOKED') {
      const rankedSlots = await dbClient.sessionTimeSlot.findMany({
        where: { sessionId: id },
        include: {
          _count: { select: { votes: { where: { vote: { status: 'JOIN' } } } } },
        },
        orderBy: [{ startTime: 'asc' }, { endTime: 'asc' }],
      });
      const requestedSlot = req.body.selectedTimeSlotId
        ? rankedSlots.find(slot => slot.id === req.body.selectedTimeSlotId)
        : null;
      const selectedSlot = requestedSlot || rankedSlots.reduce((best, slot) => (
        !best || slot._count.votes > best._count.votes ? slot : best
      ), null);

      if (req.body.selectedTimeSlotId && !requestedSlot) {
        return res.status(400).json({ error: 'Khung giờ được chọn không thuộc trận đấu này' });
      }
      if (selectedSlot) {
        updateData.selectedTimeSlotId = selectedSlot.id;
        updateData.startTime = selectedSlot.startTime;
        updateData.endTime = selectedSlot.endTime;
      }
    }

    const session = await dbClient.$transaction(async tx => {
      if (normalizedTimeSlots) {
        await syncSessionTimeSlots(tx, id, normalizedTimeSlots);
      }
      return tx.session.update({
        where: { id },
        data: updateData,
        include: {
          createdBy: {
            select: { id: true, displayName: true, avatar: true },
          },
          payer: {
            select: { id: true, displayName: true, bankInfo: true, avatar: true },
          },
          timeSlots: {
            include: {
              _count: { select: { votes: { where: { vote: { status: 'JOIN' } } } } },
            },
            orderBy: [{ startTime: 'asc' }, { endTime: 'asc' }],
          },
        },
      });
    });

    // Nếu session chuyển sang BOOKED và có totalCost, tạo payment records
    let createdPayments = [];
    if (updateData.status === 'BOOKED' && updateData.totalCost) {
      const joinedVotes = await dbClient.vote.findMany({
        where: { sessionId: id, status: 'JOIN' },
      });

      const amountPerPerson = Math.round(parseFloat(updateData.totalCost) / (updateData.splitCount || joinedVotes.length));

      // Tạo payment cho mỗi người tham gia (trừ người thanh toán)
      const paymentData = joinedVotes
        .filter(vote => vote.userId !== (updateData.payerId || session.payerId))
        .map(vote => ({
          sessionId: id,
          userId: vote.userId,
          amount: amountPerPerson,
        }));

      if (paymentData.length > 0) {
        await dbClient.payment.createMany({
          data: paymentData,
          skipDuplicates: true,
        });
        createdPayments = paymentData;
      }
    }

    if (updateData.status === 'BOOKED' && existingSession.status !== 'BOOKED') {
      safeNotify((svc) => svc.notifySessionBooked(session, { paymentsCreated: createdPayments }, dbClient));
    } else if (updateData.status === 'CANCELLED' && existingSession.status !== 'CANCELLED') {
      safeNotify((svc) => svc.notifySessionCancelled(session, req.user?.id, dbClient));
    }

    res.json({ message: 'Session updated', session });
  } catch (error) {
    next(error);
  }
};

/**
 * DELETE /api/sessions/:id
 * Admin hủy session
 */
const deleteSession = async (req, res, next) => {
  try {
    const cancellationNote = String(req.body?.cancellationNote || '').trim();
    if (!cancellationNote) {
      return res.status(400).json({ error: 'Vui lòng nhập lý do hủy trận đấu' });
    }
    if (cancellationNote.length > 500) {
      return res.status(400).json({ error: 'Ghi chú hủy trận tối đa 500 ký tự' });
    }

    const session = await prisma.session.update({
      where: { id: req.params.id },
      data: { status: 'CANCELLED', cancellationNote },
    });

    safeNotify((svc) => svc.notifySessionCancelled(session, req.user?.id));

    res.json({ message: 'Session cancelled', session });
  } catch (error) {
    next(error);
  }
};

/**
 * DELETE /api/sessions/:id/force
 * Admin xóa vĩnh viễn session (hard delete) cùng tất cả votes và payments liên quan
 */
const adminDeleteSession = async (req, res, next) => {
  try {
    const { id } = req.params;

    // Kiểm tra session có tồn tại không
    const session = await prisma.session.findUnique({
      where: { id },
    });

    if (!session) {
      return res.status(404).json({ error: 'Session not found' });
    }

    // Xóa vĩnh viễn session (votes và payments sẽ cascade delete)
    await prisma.session.delete({
      where: { id },
    });

    res.json({ message: 'Session permanently deleted' });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/sessions/:id/teams/suggestions
 * Gợi ý số lượng đội có thể chia dựa trên số người vote
 */
const getTeamSuggestions = async (req, res, next) => {
  try {
    const { id } = req.params;
    const attendedOnly = req.query.useAttendedOnly === 'true';
    const joinCount = await prisma.vote.count({
      where: { sessionId: id, status: 'JOIN', ...(attendedOnly ? { isCheckedIn: true } : {}) },
    });
    const guestCount = await prisma.guestPlayer.count({
      where: { sessionId: id, ...(attendedOnly ? { isCheckedIn: true } : { status: 'PLAYING' }) },
    });
    const totalPlayers = joinCount + guestCount;
    const suggestions = getSuggestedTeamCounts(totalPlayers);
    res.json({ totalJoin: totalPlayers, memberCount: joinCount, guestCount, suggestions });
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/sessions/:id/teams/generate
 * Chạy thuật toán chia team cân bằng theo Tier & Thủ môn
 */
const generateTeams = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { teamCount, goalkeeperOverrides, useAttendedOnly } = req.body;

    const session = await prisma.session.findUnique({
      where: { id },
      include: {
        votes: {
          include: {
            user: {
              select: { id: true, displayName: true, avatar: true, tier: true, isGoalkeeper: true },
            },
          },
          orderBy: { votedAt: 'asc' },
        },
        guests: {
          orderBy: { addedAt: 'asc' },
        },
      },
    });

    if (!session) {
      return res.status(404).json({ error: 'Session not found' });
    }

    let candidates = session.votes;

    // Nếu chọn chỉ chia những người ĐÃ ĐIỂM DANH CÓ MẶT
    if (useAttendedOnly) {
      candidates = session.votes.filter(v => v.isCheckedIn);
      const attendedGuests = (session.guests || [])
        .filter(g => g.isCheckedIn)
        .map(g => ({
          id: g.id,
          status: 'JOIN',
          votedAt: g.addedAt,
          user: {
            id: g.id,
            displayName: `${g.name} (Khách)`,
            avatar: null,
            tier: g.tier || 'C',
            isGoalkeeper: g.isGoalkeeper,
            isGuest: true,
          },
        }));
      candidates = [...candidates, ...attendedGuests];
    } else {
      // Nếu chia bình thường nhưng có guest đang đá chính (PLAYING)
      const playingGuests = (session.guests || [])
        .filter(g => g.status === 'PLAYING')
        .map(g => ({
          id: g.id,
          status: 'JOIN',
          votedAt: g.addedAt,
          user: {
            id: g.id,
            displayName: `${g.name} (Khách)`,
            avatar: null,
            tier: g.tier || 'C',
            isGoalkeeper: g.isGoalkeeper,
            isGuest: true,
          },
        }));
      candidates = [...candidates, ...playingGuests];
    }

    const result = balanceTeams(candidates, { teamCount, goalkeeperOverrides });
    res.json({ result });
  } catch (error) {
    if (error.statusCode === 400) return res.status(400).json({ error: error.message });
    next(error);
  }
};

/**
 * PUT /api/sessions/:id/teams
 * Lưu cấu hình chia đội chính thức vào Session
 */
const saveTeams = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { teams } = req.body;

    const session = await prisma.session.findUnique({
      where: { id },
    });

    if (!session) {
      return res.status(404).json({ error: 'Session not found' });
    }

    const updatedSession = await prisma.session.update({
      where: { id },
      data: { teams: stripAvatarsFromTeams(teams) },
      include: {
        createdBy: {
          select: { id: true, displayName: true, avatar: true },
        },
        payer: {
          select: { id: true, displayName: true, bankInfo: true, phone: true, avatar: true },
        },
        votes: {
          include: {
            user: {
              select: { id: true, displayName: true, avatar: true, tier: true, isGoalkeeper: true },
            },
          },
          orderBy: { votedAt: 'asc' },
        },
      },
    });

    safeNotify((svc) => svc.notifyTeamsPublished(updatedSession, req.user?.id));

    res.json({
      message: 'Lưu danh sách đội thành công',
      session: {
        ...updatedSession,
        teams: hydrateAvatarsIntoTeams(updatedSession.teams, updatedSession.votes),
      },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * DELETE /api/sessions/:id/teams
 * Xóa danh sách đội đã chia
 */
const deleteTeams = async (req, res, next) => {
  try {
    const { id } = req.params;

    const session = await prisma.session.findUnique({
      where: { id },
    });

    if (!session) {
      return res.status(404).json({ error: 'Session not found' });
    }

    const updatedSession = await prisma.session.update({
      where: { id },
      data: { teams: null },
      include: {
        createdBy: {
          select: { id: true, displayName: true, avatar: true },
        },
        payer: {
          select: { id: true, displayName: true, bankInfo: true, phone: true, avatar: true },
        },
        votes: {
          include: {
            user: {
              select: { id: true, displayName: true, avatar: true, tier: true, isGoalkeeper: true },
            },
          },
          orderBy: { votedAt: 'asc' },
        },
      },
    });

    res.json({ message: 'Đã hủy danh sách đội', session: updatedSession });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  addTimeSlot,
  getSessions,
  getSession,
  createSession,
  updateSession,
  deleteSession,
  adminDeleteSession,
  getTeamSuggestions,
  generateTeams,
  saveTeams,
  deleteTeams,
  syncSessionTimeSlots,
};
