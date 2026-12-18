// Mini game cho 2 người: Oẳn tù tì (thắng 2 ván) và Tic-tac-toe 3x3.
// Chỉ có logic thuần, không đụng socket, để kiểm thử dễ.

const GAME_TYPES = ['rps', 'ttt'];
const GAME_NAMES = { rps: 'Oẳn tù tì', ttt: 'Tic-tac-toe' };
const RPS_PICKS = ['rock', 'paper', 'scissors'];
const BEATS = { rock: 'scissors', paper: 'rock', scissors: 'paper' };
const RPS_TARGET = 2;   // ai thắng 2 ván trước thì thắng
const LINES = [
    [0, 1, 2], [3, 4, 5], [6, 7, 8],
    [0, 3, 6], [1, 4, 7], [2, 5, 8],
    [0, 4, 8], [2, 4, 6]
];

// player = { id, name }: id là clientId của người chơi
function createGame(type, player) {
    if (!GAME_TYPES.includes(type)) return null;
    const game = { type, players: [player], status: 'waiting', starter: 0 };
    reset(game);
    return game;
}

function reset(game) {
    game.status = game.players.length === 2 ? 'playing' : 'waiting';
    game.winner = null;     // 0 | 1 | 'draw'
    if (game.type === 'ttt') {
        game.board = Array(9).fill(null);
        game.turn = game.starter;
        game.line = null;
    } else {
        game.picks = [null, null];
        game.score = [0, 0];
        game.round = 1;
        game.last = null;
    }
}

const seatOf = (game, id) => game.players.findIndex(p => p.id === id);

function joinGame(game, player) {
    if (game.status !== 'waiting') return 'Ván này đã có đủ người';
    if (seatOf(game, player.id) !== -1) return 'Đang chờ người khác nhận lời';
    game.players.push(player);
    game.status = 'playing';
    return null;
}

// Trả về { error } hoặc { round } (oẳn tù tì vừa lật bài) hoặc {}
function play(game, playerId, move) {
    const seat = seatOf(game, playerId);
    if (seat === -1) return { error: 'Bạn đang xem, không phải người chơi' };
    if (game.status !== 'playing') return { error: 'Ván chưa bắt đầu hoặc đã kết thúc' };
    return game.type === 'ttt' ? playTtt(game, seat, move) : playRps(game, seat, move);
}

function playTtt(game, seat, cell) {
    if (game.turn !== seat) return { error: 'Chưa tới lượt bạn' };
    if (!Number.isInteger(cell) || cell < 0 || cell > 8 || game.board[cell] !== null) return { error: 'Ô này không đánh được' };
    game.board[cell] = seat;
    const line = LINES.find(l => l.every(i => game.board[i] === seat));
    if (line) {
        game.line = line;
        finish(game, seat);
    } else if (game.board.every(c => c !== null)) {
        finish(game, 'draw');
    } else {
        game.turn = 1 - seat;
    }
    return {};
}

function playRps(game, seat, pick) {
    if (!RPS_PICKS.includes(pick)) return { error: 'Lựa chọn không hợp lệ' };
    if (game.picks[seat]) return { error: 'Bạn đã chọn rồi' };
    game.picks[seat] = pick;
    if (!game.picks[0] || !game.picks[1]) return {};

    // Cả hai đã chọn: lật bài
    const [a, b] = game.picks;
    const winner = a === b ? 'draw' : BEATS[a] === b ? 0 : 1;
    if (winner !== 'draw') game.score[winner]++;
    game.last = { round: game.round, picks: [a, b], winner };
    game.picks = [null, null];
    game.round++;
    if (winner !== 'draw' && game.score[winner] >= RPS_TARGET) finish(game, winner);
    return { round: game.last };
}

function finish(game, winner) {
    game.status = 'over';
    game.winner = winner;
}

// Ván mới với cùng hai người, đổi người đi trước
function rematch(game, playerId) {
    if (seatOf(game, playerId) === -1) return 'Chỉ người chơi mới bắt đầu lại được';
    if (game.status !== 'over') return 'Ván chưa kết thúc';
    game.starter = 1 - game.starter;
    reset(game);
    return null;
}

// Trạng thái gửi cho từng người xem: giấu lựa chọn oẳn tù tì của đối thủ
function viewGame(game, viewerId) {
    if (!game) return null;
    const me = seatOf(game, viewerId);
    const view = {
        type: game.type,
        status: game.status,
        players: game.players.map(p => p.name),
        me,
        winner: game.winner
    };
    if (game.type === 'ttt') {
        Object.assign(view, { board: [...game.board], turn: game.turn, line: game.line });
    } else {
        Object.assign(view, {
            score: [...game.score],
            round: game.round,
            last: game.last,
            picked: game.picks.map(Boolean),
            myPick: me === -1 ? null : game.picks[me]
        });
    }
    return view;
}

// Câu tổng kết khi ván kết thúc, để đăng vào chat
function summary(game) {
    const [a, b] = game.players.map(p => p.name);
    const name = GAME_NAMES[game.type];
    if (game.winner === 'draw') return `🤝 ${a} và ${b} hoà nhau ở ${name}`;
    const winner = game.players[game.winner].name;
    const loser = game.players[1 - game.winner].name;
    const score = game.type === 'rps' ? ` ${game.score[game.winner]}–${game.score[1 - game.winner]}` : '';
    return `🏆 ${winner} thắng ${loser}${score} ở ${name}`;
}

module.exports = { createGame, joinGame, play, rematch, viewGame, summary, GAME_TYPES, GAME_NAMES, RPS_PICKS };
