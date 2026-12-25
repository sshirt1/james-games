// 🗳️ Vote together's rooms: the same shared rooms as the games (pinochle/js/rooms.js), so the home page's
// 🔑 Join with a code finds a vote room too.
import { makeRooms } from '../pinochle/js/rooms.js';

export const { NetHost, NetClient, createPeer, randomCode, hostPeerId, probeRoom } = makeRooms('vote-');
