import { describe, expect, it } from 'vitest';
import { computeFeedbackAnalytics, validateFeedbackEligibility } from '@/services/feedback/logic';
import {
  applyGameMove,
  createInitialGameState,
  sanitizeGameStateForPlayer,
} from '@/services/games/logic';
import {
  buildStockMovementIdempotencyKey,
  computeRecipeRequirements,
  isLowStock,
} from '@/services/inventory/logic';

describe('Phase 7 — Inventory Recipes & Customer Feedback Rules', () => {
  it('computes exact recipe ingredient deductions and idempotency keys', () => {
    const recipeMap = new Map([
      [
        'dish-biryani',
        [
          { ingredientId: 'ing-rice', quantityRequired: 0.25 },
          { ingredientId: 'ing-chicken', quantityRequired: 0.18 },
        ],
      ],
    ]);

    const reqs = computeRecipeRequirements(
      [
        { menuItemId: 'dish-biryani', quantity: 3 },
        { menuItemId: null, quantity: 1 },
      ],
      recipeMap
    );

    expect(reqs.get('ing-rice')).toBe(0.75);
    expect(reqs.get('ing-chicken')).toBe(0.54);
    expect(buildStockMovementIdempotencyKey('ORDER_DEDUCTION', 'ord-1', 'ing-rice')).toBe(
      'order_deduction:ord-1:ing-rice'
    );
    expect(buildStockMovementIdempotencyKey('ORDER_CANCEL_RESTORE', 'ord-1', 'ing-rice')).toBe(
      'order_cancel_restore:ord-1:ing-rice'
    );
    expect(isLowStock(4.5, 5)).toBe(true);
    expect(isLowStock(6, 5)).toBe(false);
  });

  it('enforces feedback eligibility, edit limits, and rating analytics', () => {
    expect(validateFeedbackEligibility('PREPARING').eligible).toBe(false);
    expect(validateFeedbackEligibility('SERVED').eligible).toBe(true);
    expect(
      validateFeedbackEligibility('COMPLETED', { editCount: 2, createdAt: new Date() }).eligible
    ).toBe(false);

    const stats = computeFeedbackAnalytics([
      { overallRating: 5, foodRating: 5, serviceRating: 4, waitTimeRating: 4, isComplaint: false },
      { overallRating: 2, foodRating: 2, serviceRating: 3, waitTimeRating: 1, isComplaint: true },
    ]);
    expect(stats.count).toBe(2);
    expect(stats.averageOverall).toBe(3.5);
    expect(stats.complaintsCount).toBe(1);
    expect(stats.distribution[5]).toBe(1);
    expect(stats.distribution[2]).toBe(1);
  });
});

describe('Phase 8 — Server-Validated Customer Mini-Games', () => {
  it('validates Tic-Tac-Toe turns and detects wins', () => {
    const players = [
      { id: 'p1', symbolOrSlot: 'X', displayName: 'A', score: 0 },
      { id: 'p2', symbolOrSlot: 'O', displayName: 'B', score: 0 },
    ];
    let state = createInitialGameState('TIC_TAC_TOE');
    let turn: string | null = 'p1';

    expect(() =>
      applyGameMove({
        gameType: 'TIC_TAC_TOE',
        state,
        playerId: 'p2',
        playerSlot: 'O',
        allPlayers: players,
        currentTurnPlayerId: turn,
        payload: { cell: 0 },
      })
    ).toThrow(/turn/);

    for (const move of [
      { pid: 'p1', slot: 'X', cell: 0 },
      { pid: 'p2', slot: 'O', cell: 3 },
      { pid: 'p1', slot: 'X', cell: 1 },
      { pid: 'p2', slot: 'O', cell: 4 },
      { pid: 'p1', slot: 'X', cell: 2 },
    ]) {
      const res = applyGameMove({
        gameType: 'TIC_TAC_TOE',
        state,
        playerId: move.pid,
        playerSlot: move.slot,
        allPlayers: players,
        currentTurnPlayerId: turn,
        payload: { cell: move.cell },
      });
      state = res.nextState;
      turn = res.nextTurnPlayerId;
      if (move.cell === 2) {
        expect(res.completed).toBe(true);
        expect(res.winnerPlayerId).toBe('p1');
      }
    }
  });

  it('masks hidden Rock-Paper-Scissors commits and resolves Connect Four gravity', () => {
    const players = [
      { id: 'p1', symbolOrSlot: 'P1', displayName: 'A', score: 0 },
      { id: 'p2', symbolOrSlot: 'P2', displayName: 'B', score: 0 },
    ];
    const rpsState = createInitialGameState('ROCK_PAPER_SCISSORS');
    const afterP1 = applyGameMove({
      gameType: 'ROCK_PAPER_SCISSORS',
      state: rpsState,
      playerId: 'p1',
      playerSlot: 'P1',
      allPlayers: players,
      currentTurnPlayerId: null,
      payload: { choice: 'ROCK' },
    });

    const sanitizedForP2 = sanitizeGameStateForPlayer(
      'ROCK_PAPER_SCISSORS',
      afterP1.nextState,
      'p2'
    );
    expect((sanitizedForP2.commits as Record<string, string>).p1).toBe('LOCKED');

    const c4Players = [
      { id: 'p1', symbolOrSlot: 'R', displayName: 'A', score: 0 },
      { id: 'p2', symbolOrSlot: 'Y', displayName: 'B', score: 0 },
    ];
    const c4State = createInitialGameState('CONNECT_FOUR');
    const c4Res = applyGameMove({
      gameType: 'CONNECT_FOUR',
      state: c4State,
      playerId: 'p1',
      playerSlot: 'R',
      allPlayers: c4Players,
      currentTurnPlayerId: 'p1',
      payload: { column: 0 },
    });
    const board = c4Res.nextState.board as Array<Array<string | null>>;
    expect(board[5][0]).toBe('R');
  });
});
