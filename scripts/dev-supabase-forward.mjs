#!/usr/bin/env node
// DEV CONTAINER ONLY. Forwards 127.0.0.1:54321 inside the app container to the
// host's local Supabase (host.docker.internal:54321).
//
// Why: the app uses NEXT_PUBLIC_SUPABASE_URL for both the browser and the
// server. The browser (on the host) reaches local Supabase at 127.0.0.1:54321,
// but inside the container 127.0.0.1 is the container itself. With this
// forwarder the same URL works on both sides, so no app code change is needed.
import net from "node:net";

const LISTEN_PORT = Number(process.env.SUPABASE_FORWARD_PORT ?? 54321);
const TARGET_HOST = process.env.SUPABASE_FORWARD_HOST ?? "host.docker.internal";
const TARGET_PORT = Number(process.env.SUPABASE_FORWARD_TARGET_PORT ?? 54321);

net
  .createServer((client) => {
    const upstream = net.connect(TARGET_PORT, TARGET_HOST);
    client.pipe(upstream).pipe(client);
    const close = () => {
      client.destroy();
      upstream.destroy();
    };
    client.on("error", close);
    upstream.on("error", close);
  })
  .listen(LISTEN_PORT, "127.0.0.1", () => {
    console.log(`[supabase-forward] 127.0.0.1:${LISTEN_PORT} -> ${TARGET_HOST}:${TARGET_PORT}`);
  });
