export type GameType = 'TIC_TAC_TOE' | 'TRIVIA' | 'ROCK_PAPER_SCISSORS' | 'CONNECT_FOUR';

export interface GamePlayerLite {
  id: string;
  symbolOrSlot: string;
  displayName: string;
  score: number;
}

export interface TriviaQuestion {
  id: string;
  prompt: string;
  options: string[];
  correctIndex: number;
}

export const TRIVIA_BANK: TriviaQuestion[] = [
  {
    id: 'q1',
    prompt: 'Which spice gives traditional Biryani its golden-yellow aroma?',
    options: ['Saffron', 'Star Anise', 'Fenugreek', 'Sumac'],
    correctIndex: 0,
  },
  {
    id: 'q2',
    prompt: 'What is Paneer traditionally coagulated with in Indian kitchens?',
    options: ['Rennet', 'Lemon juice or vinegar', 'Baking soda', 'Yeast'],
    correctIndex: 1,
  },
  {
    id: 'q3',
    prompt: 'A classic Tandoor clay oven cooks bread primarily via:',
    options: ['Steam', 'Radiant heat & charcoal', 'Induction', 'Sous-vide'],
    correctIndex: 1,
  },
  {
    id: 'q4',
    prompt: 'Which lentil is used to make traditional Dal Makhani?',
    options: ['Black Urad Dal', 'Yellow Moong', 'Green Pea', 'Chickpea'],
    correctIndex: 0,
  },
  {
    id: 'q5',
    prompt: 'What temperature range keeps hot cooked food safely out of the danger zone?',
    options: ['Above 60°C (140°F)', '20°C – 30°C', '35°C – 45°C', '10°C – 15°C'],
    correctIndex: 0,
  },
];

export function createInitialGameState(gameType: GameType): Record<string, unknown> {
  switch (gameType) {
    case 'TIC_TAC_TOE':
      return {
        board: Array(9).fill(null) as Array<string | null>,
        isDraw: false,
      };
    case 'CONNECT_FOUR':
      return {
        // 6 rows x 7 cols
        board: Array.from({ length: 6 }, () => Array(7).fill(null)) as Array<Array<string | null>>,
        isDraw: false,
      };
    case 'ROCK_PAPER_SCISSORS':
      return {
        round: 1,
        maxRounds: 3,
        commits: {} as Record<string, 'ROCK' | 'PAPER' | 'SCISSORS'>,
        history: [] as Array<{
          round: number;
          choices: Record<string, string>;
          winnerPlayerId: string | null;
        }>,
      };
    case 'TRIVIA':
      return {
        questions: TRIVIA_BANK.map(({ id, prompt, options }) => ({ id, prompt, options })),
        answersByPlayer: {} as Record<string, Record<string, number>>,
      };
  }
}

function checkTicTacToeWinner(board: Array<string | null>): string | null {
  const lines = [
    [0, 1, 2],
    [3, 4, 5],
    [6, 7, 8],
    [0, 3, 6],
    [1, 4, 7],
    [2, 5, 8],
    [0, 4, 8],
    [2, 4, 6],
  ];
  for (const [a, b, c] of lines) {
    if (board[a] && board[a] === board[b] && board[a] === board[c]) {
      return board[a];
    }
  }
  return null;
}

function checkConnectFourWinner(board: Array<Array<string | null>>): string | null {
  const rows = 6;
  const cols = 7;
  const dirs = [
    [0, 1],
    [1, 0],
    [1, 1],
    [1, -1],
  ];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const token = board[r][c];
      if (!token) continue;
      for (const [dr, dc] of dirs) {
        let count = 1;
        for (let k = 1; k < 4; k++) {
          const nr = r + dr * k;
          const nc = c + dc * k;
          if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) break;
          if (board[nr][nc] !== token) break;
          count += 1;
        }
        if (count === 4) return token;
      }
    }
  }
  return null;
}

export function applyGameMove(params: {
  gameType: GameType;
  state: Record<string, unknown>;
  playerId: string;
  playerSlot: string;
  allPlayers: GamePlayerLite[];
  currentTurnPlayerId: string | null;
  payload: Record<string, unknown>;
}): {
  nextState: Record<string, unknown>;
  nextTurnPlayerId: string | null;
  completed: boolean;
  winnerPlayerId: string | null;
  playerScores?: Record<string, number>;
} {
  const { gameType, state, playerId, playerSlot, allPlayers, currentTurnPlayerId, payload } = params;
  const otherPlayer = allPlayers.find((p) => p.id !== playerId) ?? null;

  if (gameType === 'TIC_TAC_TOE') {
    if (currentTurnPlayerId && currentTurnPlayerId !== playerId) {
      throw new Error('Wait for your turn.');
    }
    const cell = Number(payload.cell);
    if (!Number.isInteger(cell) || cell < 0 || cell > 8) {
      throw new Error('Invalid board cell (0-8).');
    }
    const board = [...((state.board as Array<string | null>) || Array(9).fill(null))];
    if (board[cell] !== null) {
      throw new Error('That square is already occupied.');
    }
    board[cell] = playerSlot;
    const winSlot = checkTicTacToeWinner(board);
    const full = board.every((v) => v !== null);
    const winner = winSlot ? allPlayers.find((p) => p.symbolOrSlot === winSlot)?.id ?? null : null;
    const completed = Boolean(winner || full);
    return {
      nextState: { board, isDraw: !winner && full },
      nextTurnPlayerId: completed ? null : otherPlayer?.id ?? playerId,
      completed,
      winnerPlayerId: winner,
    };
  }

  if (gameType === 'CONNECT_FOUR') {
    if (currentTurnPlayerId && currentTurnPlayerId !== playerId) {
      throw new Error('Wait for your turn.');
    }
    const col = Number(payload.column);
    if (!Number.isInteger(col) || col < 0 || col > 6) {
      throw new Error('Invalid column (0-6).');
    }
    const board = ((state.board as Array<Array<string | null>>) || []).map((r) => [...r]);
    let placedRow = -1;
    for (let r = 5; r >= 0; r--) {
      if (board[r][col] === null) {
        board[r][col] = playerSlot;
        placedRow = r;
        break;
      }
    }
    if (placedRow === -1) {
      throw new Error('That column is full.');
    }
    const winSlot = checkConnectFourWinner(board);
    const full = board[0].every((v) => v !== null);
    const winner = winSlot ? allPlayers.find((p) => p.symbolOrSlot === winSlot)?.id ?? null : null;
    const completed = Boolean(winner || full);
    return {
      nextState: { board, isDraw: !winner && full },
      nextTurnPlayerId: completed ? null : otherPlayer?.id ?? playerId,
      completed,
      winnerPlayerId: winner,
    };
  }

  if (gameType === 'ROCK_PAPER_SCISSORS') {
    const choice = payload.choice;
    if (choice !== 'ROCK' && choice !== 'PAPER' && choice !== 'SCISSORS') {
      throw new Error('Choice must be ROCK, PAPER, or SCISSORS.');
    }
    const commits = { ...((state.commits as Record<string, 'ROCK' | 'PAPER' | 'SCISSORS'>) || {}) };
    if (commits[playerId]) {
      throw new Error('You have already locked your move for this round.');
    }
    commits[playerId] = choice;
    const history = [...((state.history as Array<{ round: number; choices: Record<string, string>; winnerPlayerId: string | null }>) || [])];
    const round = Number(state.round || 1);
    const maxRounds = Number(state.maxRounds || 3);

    const scores: Record<string, number> = {};
    for (const p of allPlayers) scores[p.id] = p.score;

    if (allPlayers.length >= 2 && allPlayers.every((p) => Boolean(commits[p.id]))) {
      const [p1, p2] = allPlayers;
      const c1 = commits[p1.id];
      const c2 = commits[p2.id];
      let roundWinner: string | null = null;
      if (c1 !== c2) {
        const p1Wins =
          (c1 === 'ROCK' && c2 === 'SCISSORS') ||
          (c1 === 'PAPER' && c2 === 'ROCK') ||
          (c1 === 'SCISSORS' && c2 === 'PAPER');
        roundWinner = p1Wins ? p1.id : p2.id;
        scores[roundWinner] = (scores[roundWinner] ?? 0) + 1;
      }
      history.push({ round, choices: { ...commits }, winnerPlayerId: roundWinner });

      const topScore = Math.max(...Object.values(scores));
      const completed = round >= maxRounds || topScore >= 2;
      let matchWinner: string | null = null;
      if (completed && scores[p1.id] !== scores[p2.id]) {
        matchWinner = scores[p1.id] > scores[p2.id] ? p1.id : p2.id;
      }

      return {
        nextState: {
          round: completed ? round : round + 1,
          maxRounds,
          commits: {},
          history,
        },
        nextTurnPlayerId: null,
        completed,
        winnerPlayerId: matchWinner,
        playerScores: scores,
      };
    }

    return {
      nextState: { round, maxRounds, commits, history },
      nextTurnPlayerId: null,
      completed: false,
      winnerPlayerId: null,
      playerScores: scores,
    };
  }

  // TRIVIA
  const questionId = String(payload.questionId || '');
  const optionIndex = Number(payload.optionIndex);
  const question = TRIVIA_BANK.find((q) => q.id === questionId);
  if (!question) {
    throw new Error('Unknown trivia question.');
  }
  if (!Number.isInteger(optionIndex) || optionIndex < 0 || optionIndex >= question.options.length) {
    throw new Error('Invalid trivia option.');
  }

  const answersByPlayer = {
    ...((state.answersByPlayer as Record<string, Record<string, number>>) || {}),
  };
  const playerAnswers = { ...(answersByPlayer[playerId] || {}) };
  if (playerAnswers[questionId] !== undefined) {
    throw new Error('You already answered this question.');
  }
  playerAnswers[questionId] = optionIndex;
  answersByPlayer[playerId] = playerAnswers;

  const scores: Record<string, number> = {};
  for (const p of allPlayers) {
    const pAns = answersByPlayer[p.id] || {};
    scores[p.id] = TRIVIA_BANK.reduce(
      (sum, q) => sum + (pAns[q.id] === q.correctIndex ? 1 : 0),
      0
    );
  }

  const completed = allPlayers.every(
    (p) => Object.keys(answersByPlayer[p.id] || {}).length >= TRIVIA_BANK.length
  );

  let winnerId: string | null = null;
  if (completed && allPlayers.length >= 2) {
    const sorted = [...allPlayers].sort((a, b) => scores[b.id] - scores[a.id]);
    if (sorted[0] && sorted[1] && scores[sorted[0].id] > scores[sorted[1].id]) {
      winnerId = sorted[0].id;
    }
  }

  return {
    nextState: {
      questions: state.questions,
      answersByPlayer,
    },
    nextTurnPlayerId: null,
    completed,
    winnerPlayerId: winnerId,
    playerScores: scores,
  };
}

export function sanitizeGameStateForPlayer(
  gameType: GameType,
  state: Record<string, unknown>,
  viewerPlayerId?: string | null
): Record<string, unknown> {
  if (gameType !== 'ROCK_PAPER_SCISSORS') return state;
  const commits = (state.commits as Record<string, string>) || {};
  const maskedCommits: Record<string, string> = {};
  for (const [pid, val] of Object.entries(commits)) {
    maskedCommits[pid] = pid === viewerPlayerId ? val : 'LOCKED';
  }
  return { ...state, commits: maskedCommits };
}
