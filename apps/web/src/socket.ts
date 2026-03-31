export function connectRealtime(onUpdate: () => void) {
  const socket = new WebSocket("ws://localhost:4000");
  socket.onmessage = (event) => {
    const message = JSON.parse(event.data);
    if (message.type === "state:update") {
      onUpdate();
    }
  };
  return socket;
}
