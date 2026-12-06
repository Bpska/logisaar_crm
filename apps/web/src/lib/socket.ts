import { io, type Socket } from 'socket.io-client';
import { useAuthStore } from '@/stores/auth';

const WS_URL: string = import.meta.env.VITE_WS_URL ?? '';

/** Connect to the `/ws` Socket.IO namespace, authenticating with the current access token. */
export function connectSocket(): Socket {
  const token = useAuthStore.getState().accessToken;
  return io(`${WS_URL}/ws`, {
    auth: { token },
    transports: ['websocket', 'polling'],
    reconnectionDelayMax: 15_000,
  });
}
