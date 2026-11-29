import { expect, test } from "bun:test";

import { rewriteAppEntry } from "../e2e/support";

interface Server {
  command: string;
  url: string;
  reuseExistingServer: boolean;
  env?: Record<string, string>;
}

function config(file: string, ports: { desktop?: string; web?: string; host?: string } = {}) {
  const url = new URL(`../${file}`, import.meta.url).href;
  const result = Bun.spawnSync(
    [
      process.execPath,
      "-e",
      `const {default:c} = await import(${JSON.stringify(url)}); console.log(JSON.stringify({baseURL:c.use.baseURL,webServer:c.webServer}));`,
    ],
    {
      env: {
        ...process.env,
        ROTLI_E2E_PORT: ports.desktop ?? "",
        ROTLI_WEB_E2E_PORT: ports.web ?? "",
        ROTLI_E2E_HOST_PORT: ports.host ?? "",
      },
    },
  );
  if (result.exitCode !== 0) throw new Error(result.stderr.toString());
  const { baseURL, webServer } = JSON.parse(result.stdout.toString()) as {
    baseURL: string;
    webServer: Server | Server[];
  };
  const servers = [webServer].flat();
  return { baseURL, webServer: servers[0]!, servers };
}

test("Web tests can use an isolated port for both browser and server", () => {
  const web = config("playwright.web.config.ts", { desktop: "1462", web: "1463" });
  expect(web.baseURL).toBe("http://localhost:1463");
  expect(web.webServer.url).toBe("http://localhost:1463/app/");
  expect(web.webServer.command).toContain("--port 1463 --strictPort");
});

test.each(["playwright.config.ts", "playwright.web.config.ts"])(
  "%s refuses to reuse another checkout's server",
  (file) => {
    const { servers } = config(file);
    expect(servers.map((server) => server.reuseExistingServer)).toEqual(servers.map(() => false));
  },
);

test("the desktop lane's second server is the same twin built as another app, on its own port", () => {
  const second = (ports?: { desktop?: string; host?: string }) =>
    config("playwright.config.ts", ports).servers[1]!;
  expect(second().url).toBe("http://localhost:1423");
  expect(second().env?.ROTLI_APP_IDENTIFIER).toBe("com.example.host");
  expect(second().env?.ROTLI_VITE_CACHE_DIR).toBeTruthy();
  expect(second({ desktop: "1462" }).url).toBe("http://localhost:1465");
  expect(second({ host: "1470" }).command).toContain("--port 1470 --strictPort");
  // the first is standalone Rotli: it names no other app
  expect(config("playwright.config.ts").webServer.env).toBeUndefined();
}, 20_000);

test("the two lanes retain their defaults and independent overrides", () => {
  expect(config("playwright.config.ts").baseURL).toBe("http://localhost:1420");
  expect(config("playwright.web.config.ts").baseURL).toBe("http://localhost:1435");
  const desktop = config("playwright.config.ts", { desktop: "1462", web: "1463" });
  expect(desktop.baseURL).toBe("http://localhost:1462");
  expect(desktop.webServer.url).toBe("http://localhost:1462");
  expect(desktop.webServer.command).toContain("--port 1462 --strictPort");
}, 15_000);

test("a host spec's entry swap finds the plain entry and Vite's stamped one, and fails on neither", () => {
  // Vite stamps the entry once a source file has changed under a running server
  for (const src of ["/src/main.tsx", "/src/main.tsx?t=1795916770799"]) {
    const entry = `<script type="module" src="${src}">`;
    expect(rewriteAppEntry(`<body>${entry}</script></body>`, (tag) => `<host></host>${tag}`)).toBe(
      `<body><host></host>${entry}</script></body>`,
    );
  }
  // a swap that matched nothing would test standalone Rotli in silence
  expect(() => rewriteAppEntry('<script type="module" src="/src/other.tsx">', () => "")).toThrow(
    "no app entry",
  );
});
