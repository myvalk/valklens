import { describe, expect, it } from 'vitest';
import {
  START_FEN,
  createTimelineFromFen,
  detectPlayerFromUrl,
  extractUscfOnlineTournaments,
  fenToPieceMap,
  formatClockSeconds,
  formatSupplementMonth,
  formatUscfRatingValue,
  getAvailableCastlingRights,
  getChessComAnalysisUrl,
  getCurrentFen,
  getFenCastling,
  getFenEnPassant,
  getInCheckColor,
  getLegalUciMoves,
  getLichessAnalysisUrl,
  getThreatFen,
  getValidEnPassantSquares,
  hasBothKings,
  inferCastlingRights,
  inferTurnFromLastMove,
  isPromotionMove,
  loadTimelineFromPgn,
  lookupOpening,
  lookupOpeningForTimeline,
  normalizeFen,
  parseLiveChessCloudGame,
  parseLiveChessCloudId,
  parseLiveChessCloudMoveToken,
  parseLiveChessCloudTarget,
  parseUscfEventId,
  parseUscfPlayerId,
  parseUscfPlayerProfile,
  pickDefaultBroadcastRound,
  pieceMapToFen,
  playMoveOnTimeline,
  playUciSequenceOnTimeline,
  resolveCheckTurn,
  rotateFen180,
  setFenEnPassant,
  setFenTurn,
  timelineToPgn,
  toggleFenCastlingRight,
  uciLineToSan,
  validateAndNormalizeFen,
  validatePositionForEngine,
} from './index.js';

describe('@valklens/core FEN utilities', () => {
  it('normalizes bare piece placement with inferred castling rights', () => {
    const fen = normalizeFen('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR', 'b');
    expect(fen).toBe('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1');
  });

  it('infers partial castling rights when king/rook moved', () => {
    expect(inferCastlingRights('rnbq1rk1/pppppppp/8/8/8/8/PPPPPPPP/R3K2R')).toBe('KQ');
  });

  it('flips side to move cleanly and clears en passant', () => {
    const fen = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1';
    expect(setFenTurn(fen, 'w')).toBe(
      'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 1'
    );
  });

  it('rotates a board placement 180 degrees', () => {
    const inverted = 'RNBKQBNR/PPPPPPPP/8/8/8/8/pppppppp/rnbkqbnr w - - 0 1';
    expect(rotateFen180(inverted)).toBe(START_FEN);
  });

  it('round-trips FEN <-> piece map for board editing', () => {
    const map = fenToPieceMap(START_FEN);
    expect(map.get('e1')).toEqual({ color: 'white', role: 'king' });
    expect(map.get('d8')).toEqual({ color: 'black', role: 'queen' });
    map.delete('e2');
    map.set('e4', { color: 'white', role: 'pawn' });
    const next = pieceMapToFen(map, 'b', 'KQkq');
    expect(next).toBe('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1');
  });

  it('validates FENs and rejects malformed ones', () => {
    expect(validateAndNormalizeFen('8/8/8/8/8/8/8/K6k').valid).toBe(true);
    expect(validateAndNormalizeFen('not-a-fen').valid).toBe(false);
    expect(hasBothKings(START_FEN)).toBe(true);
    expect(hasBothKings('8/8/8/8/8/8/8/K7 w - - 0 1')).toBe(false);
  });

  it('toggles castling rights and computes valid en passant squares', () => {
    expect(getFenCastling(START_FEN)).toBe('KQkq');
    expect(getAvailableCastlingRights(START_FEN)).toBe('KQkq');

    const noWk = toggleFenCastlingRight(START_FEN, 'K');
    expect(getFenCastling(noWk)).toBe('Qkq');
    expect(getFenCastling(toggleFenCastlingRight(noWk, 'K'))).toBe('KQkq');

    const noRooks = '4k3/8/8/8/8/8/8/4K3 w - - 0 1';
    expect(getAvailableCastlingRights(noRooks)).toBe('-');
    expect(getFenCastling(toggleFenCastlingRight(noRooks, 'K'))).toBe('-');

    const epFen = 'rnbqkbnr/ppp1pppp/8/3pP3/8/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2';
    expect(getValidEnPassantSquares(epFen)).toEqual(['d6']);
    const withEp = setFenEnPassant(epFen, 'd6');
    expect(getFenEnPassant(withEp)).toBe('d6');
    expect(validateAndNormalizeFen(withEp).valid).toBe(true);
    expect(getFenEnPassant(setFenEnPassant(withEp, '-'))).toBe('-');
  });
});

describe('@valklens/core PGN & timeline', () => {
  it('plays legal moves and generates PGN with SetUp/FEN headers', () => {
    const baseFen = 'rnb1k1nr/ppp1pp1p/6p1/3q4/5P2/2P2N2/P1PP2PP/R1BQKB1R b KQkq - 0 1';
    let tl = createTimelineFromFen(baseFen);
    tl = playMoveOnTimeline(tl, 'd5', 'e4')!;
    expect(tl).not.toBeNull();
    expect(tl.moves[0].san).toBe('Qe4+');
    expect(getCurrentFen(tl)).toContain(' w ');

    const pgn = timelineToPgn(tl);
    expect(pgn).toContain('[SetUp "1"]');
    expect(pgn).toContain(`[FEN "${baseFen}"]`);
    expect(pgn).toContain('1... Qe4+');

    const reloaded = loadTimelineFromPgn(pgn);
    expect(reloaded.error).toBeUndefined();
    expect(reloaded.timeline?.moves.length).toBe(1);
    expect(reloaded.timeline?.moves[0].san).toBe('Qe4+');
  });

  it('converts UCI lines to SAN', () => {
    expect(uciLineToSan(START_FEN, ['e2e4', 'e7e5', 'g1f3'])).toEqual([
      'e4',
      'e5',
      'Nf3',
    ]);
  });

  it('computes side-accurate legal UCI moves', () => {
    const whiteMoves = getLegalUciMoves(START_FEN);
    expect(whiteMoves.has('e2e4')).toBe(true);
    expect(whiteMoves.has('e7e5')).toBe(false);

    const afterE4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
    const blackMoves = getLegalUciMoves(afterE4);
    expect(blackMoves.has('e7e5')).toBe(true);
    expect(blackMoves.has('e2e4')).toBe(false);

    const promoFen = '8/4P3/8/8/8/8/8/4K2k w - - 0 1';
    const promoMoves = getLegalUciMoves(promoFen);
    expect(promoMoves.has('e7e8q')).toBe(true);
    expect(promoMoves.has('e7e8n')).toBe(true);
  });

  it('auto-resolves turn when opponent king is in check and validates engine legality', () => {
    const illegalWhiteTurn = '8/3R2k1/4p1p1/4P1b1/1P3r1P/7K/8/8 w - - 0 1';
    expect(validatePositionForEngine(illegalWhiteTurn)).toContain('Black');
    const resolved = resolveCheckTurn(illegalWhiteTurn);
    expect(resolved).toBe('8/3R2k1/4p1p1/4P1b1/1P3r1P/7K/8/8 b - - 0 1');
    expect(validatePositionForEngine(resolved)).toBeNull();
    expect(validatePositionForEngine('4k3/8/8/8/8/8/8/P3K3 w - - 0 1')).toContain('pawns');
  });

  it('detects check color, promotion moves, and plays multi-move UCI sequences', () => {
    expect(getInCheckColor(START_FEN)).toBe(false);
    expect(getInCheckColor('6R1/8/p3K1kp/8/6p1/P7/7P/8 b - - 0 1')).toBe('black');
    expect(getInCheckColor('4k3/8/8/8/8/8/4r3/4K3 w - - 0 1')).toBe('white');

    const promoFen = '3r4/4P3/8/8/8/8/8/4K2k w - - 0 1';
    expect(isPromotionMove(promoFen, 'e7', 'e8')).toBe(true);
    expect(isPromotionMove(promoFen, 'e7', 'd8')).toBe(true);
    expect(isPromotionMove(promoFen, 'e1', 'e2')).toBe(false);

    const tl = createTimelineFromFen(START_FEN);
    const jumped = playUciSequenceOnTimeline(tl, ['e2e4', 'e7e5', 'g1f3']);
    expect(jumped?.moves.map((m) => m.san)).toEqual(['e4', 'e5', 'Nf3']);
    expect(jumped?.currentIndex).toBe(3);
  });

  it('looks up offline ECO openings by FEN and timeline and computes null-move threat FEN', () => {
    // Sicilian Najdorf scanned directly without move history
    const najdorfFen = 'rnbqkb1r/1p2pppp/p2p1n2/8/3NP3/2N5/PPP2PPP/R1BQKB1R w KQkq - 0 6';
    expect(lookupOpening(najdorfFen)).toEqual({ eco: 'B90', name: 'Sicilian: Najdorf' });

    // Timeline retains last matched opening after leaving book
    const tl = createTimelineFromFen(START_FEN);
    const played = playUciSequenceOnTimeline(tl, ['e2e4', 'c7c5', 'g1f3', 'd7d6', 'd2d4', 'c5d4', 'f3d4', 'g8f6', 'b1c3', 'a7a6', 'h2h3'])!;
    expect(lookupOpeningForTimeline(played)).toEqual({ eco: 'B90', name: 'Sicilian: Najdorf' });

    // Threat FEN flips side-to-move when not in check, and returns null when in check
    expect(getThreatFen(START_FEN)).toBe('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR b KQkq - 0 1');
    expect(getThreatFen('6R1/8/p3K1kp/8/6p1/P7/7P/8 b - - 0 1')).toBeNull();
  });

  it('parses LiveChessCloud URLs, move tokens, clocks, and game JSON snapshots', () => {
    const id = 'f5bf832b-b332-4044-873e-5a41b043128f';
    expect(parseLiveChessCloudId(`https://view.livechesscloud.com/#${id}`)).toBe(id);
    expect(parseLiveChessCloudId(id.toUpperCase())).toBe(id);
    expect(parseLiveChessCloudId('not-a-broadcast')).toBeNull();

    expect(
      parseLiveChessCloudTarget(
        `https://1.pool.livechesscloud.com/get/${id}/round-4/game-3.json?poll`
      )
    ).toEqual({ provider: 'livechesscloud', id, roundNumber: 4, boardNumber: 3 });

    expect(parseLiveChessCloudMoveToken('d4 3300+3')).toEqual({
      san: 'd4',
      remainingSec: 3300,
      spentSec: 3,
    });
    expect(parseLiveChessCloudMoveToken('Rb6 +148')).toEqual({
      san: 'Rb6',
      spentSec: 148,
    });
    expect(formatClockSeconds(3300)).toBe('55:00');
    expect(formatClockSeconds(3665)).toBe('1:01:05');

    expect(
      pickDefaultBroadcastRound([
        { roundNumber: 1, gameCount: 8, liveCount: 0 },
        { roundNumber: 2, gameCount: 8, liveCount: 3 },
        { roundNumber: 3, gameCount: 0, liveCount: 0 },
      ])
    ).toBe(2);

    const snap = parseLiveChessCloudGame(
      {
        live: true,
        result: 'ONGOING',
        moves: ['d4 3300+3', 'Nf6 3289+16', 'c4 3295+5'],
      },
      'etag-1'
    );
    expect(snap.live).toBe(true);
    expect(snap.result).toBeUndefined();
    expect(snap.moveCount).toBe(3);
    expect(snap.whiteClockSec).toBe(3295);
    expect(snap.blackClockSec).toBe(3289);
    expect(snap.clockRunning).toBe('b');
    expect(snap.timeline.moves.map((m) => m.san)).toEqual(['d4', 'Nf6', 'c4']);
    expect(snap.etag).toBe('etag-1');
  });
});

describe('@valklens/core export URLs', () => {
  it('builds Lichess and Chess.com analysis URLs', () => {
    expect(getLichessAnalysisUrl(START_FEN, 'black')).toBe(
      'https://lichess.org/analysis/standard/rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR_w_KQkq_-_0_1?color=black'
    );
    expect(getChessComAnalysisUrl(START_FEN, 'black')).toContain(
      'https://www.chess.com/analysis?fen='
    );
    expect(getChessComAnalysisUrl(START_FEN, 'black')).toContain('flip=true');
  });
});

describe('@valklens/core last-move turn inference', () => {
  function makeSyntheticBoard(
    highlights: { r: number; c: number; rgb: [number, number, number] }[] = []
  ) {
    const size = 256;
    const sq = size / 8;
    const rgba = new Uint8Array(size * size * 4);
    const hlMap = new Map(highlights.map((h) => [`${h.r},${h.c}`, h.rgb]));
    for (let y = 0; y < size; y++) {
      const r = Math.floor(y / sq);
      for (let x = 0; x < size; x++) {
        const c = Math.floor(x / sq);
        const rgb =
          hlMap.get(`${r},${c}`) ?? ((r + c) % 2 === 0 ? [240, 217, 181] : [181, 136, 99]);
        const off = (y * size + x) * 4;
        rgba[off] = rgb[0];
        rgba[off + 1] = rgb[1];
        rgba[off + 2] = rgb[2];
        rgba[off + 3] = 255;
      }
    }
    return { rgba, width: size, height: size };
  }

  it('infers White to move when Black moved last (highlighted g1 -> h1)', () => {
    const img = makeSyntheticBoard([
      { r: 7, c: 6, rgb: [170, 162, 58] }, // g1 empty
      { r: 7, c: 7, rgb: [205, 210, 106] }, // h1 black rook
    ]);
    const turn = inferTurnFromLastMove(
      img,
      { x0: 0, y0: 0, x1: 256, y1: 256 },
      '8/8/5k2/6RK/5P1P/8/8/7r',
      'white'
    );
    expect(turn).toBe('w');
  });

  it('infers Black to move when White moved last (highlighted e7 -> e8)', () => {
    const img = makeSyntheticBoard([
      { r: 1, c: 4, rgb: [186, 202, 68] }, // e7 empty
      { r: 0, c: 4, rgb: [246, 246, 105] }, // e8 white rook
    ]);
    const turn = inferTurnFromLastMove(
      img,
      { x0: 0, y0: 0, x1: 256, y1: 256 },
      '4R3/8/5k2/7K/5P1P/8/8/6r1',
      'white'
    );
    expect(turn).toBe('b');
  });

  it('returns null when no last-move highlight is present', () => {
    const img = makeSyntheticBoard([]);
    const turn = inferTurnFromLastMove(
      img,
      { x0: 0, y0: 0, x1: 256, y1: 256 },
      START_FEN.split(' ')[0],
      'white'
    );
    expect(turn).toBeNull();
  });
});

describe('@valklens/core USCF player utilities', () => {
  it('parses USCF & FIDE player URLs and raw IDs', () => {
    expect(parseUscfPlayerId('12847250')).toBe('12847250');
    expect(parseUscfPlayerId('https://ratings.uschess.org/player/12847250')).toBe('12847250');
    expect(
      parseUscfPlayerId('https://www.uschess.org/msa/MbrDtlMain.php?12847250')
    ).toBe('12847250');
    expect(parseUscfPlayerId('not-an-id')).toBeNull();

    expect(detectPlayerFromUrl('https://ratings.uschess.org/player/12847250')).toEqual({
      federation: 'uscf',
      id: '12847250',
      url: 'https://ratings.uschess.org/player/12847250',
    });
    expect(detectPlayerFromUrl('https://ratings.fide.com/profile/2023970')).toEqual({
      federation: 'fide',
      id: '2023970',
      url: 'https://ratings.fide.com/profile/2023970',
    });
    expect(detectPlayerFromUrl('https://lichess.org/')).toBeNull();
  });

  it('parses published, current, to-be-published, and online ratings + online tournaments', () => {
    const member = {
      id: '12847250',
      firstName: 'Ray',
      lastName: 'Robson',
      stateRep: 'MO',
      status: 'Active',
      expirationDate: '2030-12-31',
      fideId: '2023970',
      fideTitle: 'G',
      ratings: [
        { rating: 2712, ratingSystem: 'R', isProvisional: false },
        { rating: 2569, ratingSystem: 'Q', isProvisional: false },
        { rating: 2735, ratingSystem: 'B', isProvisional: false },
        { rating: 2806, ratingSystem: 'OR', isProvisional: true, gamesPlayed: 21 },
      ],
    };
    const supplements = {
      items: [
        {
          ratingSupplementDate: '2027-02-01',
          ratings: [
            { source: 'R', rating: 2715 },
            { source: 'OR', rating: 2810, provisionalGameCount: 22 },
          ],
        },
        {
          ratingSupplementDate: '2027-01-01',
          ratings: [
            { source: 'R', rating: 2708 },
            { source: 'Q', rating: 2569 },
            { source: 'OR', rating: 2806, provisionalGameCount: 21 },
          ],
        },
      ],
    };

    const profile = parseUscfPlayerProfile(member, supplements, new Date('2027-01-15T12:00:00Z'));
    expect(profile.fullName).toBe('Ray Robson');
    expect(profile.publishedSupplementDate).toBe('2027-01-01');
    expect(profile.nextSupplementDate).toBe('2027-02-01');
    expect(formatSupplementMonth(profile.publishedSupplementDate)).toBe('Jan 2027');
    expect(profile.otb.regular.published?.rating).toBe(2708);
    expect(profile.otb.regular.current?.rating).toBe(2712);
    expect(profile.otb.regular.toBePublished?.rating).toBe(2715);
    expect(profile.hasOnlineRatings).toBe(true);
    expect(formatUscfRatingValue(profile.online.regular.current)).toBe('2806/P21');

    const sections = {
      items: [
        {
          id: 'otb-1',
          sectionNumber: 1,
          ratingSystem: 'R',
          ratingRecords: [{ ratingSource: 'R', preRating: 2700, postRating: 2708 }],
          event: { id: '202611150633', name: 'Thanksgiving Open', startDate: '2026-11-15' },
        },
        {
          id: 'onl-1',
          sectionNumber: 1,
          sectionName: 'Open',
          startDate: '2026-12-20',
          endDate: '2026-12-20',
          ratingSystem: 'OR',
          ratingRecords: [
            { ratingSource: 'OR', preRating: 2790, postRating: 2806, postProvisionalGameCount: 21 },
          ],
          event: { id: '202612201482', name: 'Winter Online Swiss', stateCode: 'MO' },
        },
      ],
    };
    const onlineOnly = extractUscfOnlineTournaments(sections);
    expect(onlineOnly).toHaveLength(1);
    expect(onlineOnly[0].eventName).toBe('Winter Online Swiss');
    expect(onlineOnly[0].ratingSystem).toBe('OR');
    expect(onlineOnly[0].delta).toBe(16);
    expect(onlineOnly[0].eventUrl).toBe('https://ratings.uschess.org/event/202612201482');
    expect(parseUscfEventId(onlineOnly[0].eventUrl)).toBe('202612201482');
    expect(
      parseUscfEventId('https://www.uschess.org/msa/XtblMain.php?202612201482.1-12847250')
    ).toBe('202612201482');
    expect(parseUscfEventId('https://ratings.uschess.org/player/12847250')).toBeNull();
  });
});
