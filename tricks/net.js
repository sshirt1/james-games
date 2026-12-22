// This game's online rooms. The code is shared by all the games: pinochle/js/rooms.js.
import { makeRooms } from '../pinochle/js/rooms.js';

export const { NetHost, NetClient, createPeer, randomCode, hostPeerId, probeRoom } = makeRooms(`tricks-${window.TRICK}-`);
