"use client";

import { useEffect, useState } from "react";
import { io, Socket } from "socket.io-client";
import { ServerToClientEvents, ClientToServerEvents } from "@/lib/types";

export function usePortSocket() {
  const [socket, setSocket] = useState<Socket<ServerToClientEvents, ClientToServerEvents> | null>(
    null
  );
  const [isConnected, setIsConnected] = useState(false);

  useEffect(() => {
    const socketUrl =
      process.env.NEXT_PUBLIC_SOCKET_URL ||
      (typeof window !== "undefined" ? window.location.origin : "http://localhost:3000");

    const socketInstance: Socket<ServerToClientEvents, ClientToServerEvents> = io(socketUrl, {
      path: "/socket.io/",
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1500,
      timeout: 5000,
      autoConnect: true,
      transports: ["websocket", "polling"],
    });

    socketInstance.on("connect", () => {
      console.log("[Socket.IO] Connected to ferry tracker stream:", socketInstance.id);
      setIsConnected(true);
      socketInstance.emit("subscribe:fleet");
    });

    socketInstance.on("disconnect", () => {
      console.log("[Socket.IO] Disconnected from stream");
      setIsConnected(false);
    });

    setSocket(socketInstance);

    return () => {
      socketInstance.disconnect();
      setSocket(null);
    };
  }, []);

  return {
    socket,
    isConnected,
  };
}
