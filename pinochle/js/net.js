// This game's online rooms. The code is shared by all the games: pinochle/js/rooms.js.
import { makeRooms } from './rooms.js';

export const { NetHost, NetClient, createPeer, randomCode, hostPeerId, probeRoom } = makeRooms('pinochle-clab-');
