import assert from "node:assert/strict";
import test from "node:test";

test("changing search origins isolates both the key and the cached CA", async (t) => {
  const original = process.env;
  const previousFetch = globalThis.fetch;
  t.after(() => {
    process.env = original;
    globalThis.fetch = previousFetch;
  });
  process.env = { NODE_ENV: "test", TWITTERAPI_IO_KEY: "legacy" };
  const { fetchRecentTweets } = await import("../lib/data/twitter");
  const calls: string[] = [];
  globalThis.fetch = async (input, init) => {
    const url = new URL(String(input));
    const key = new Headers(init?.headers).get("x-api-key");
    calls.push([url.host, key, init?.redirect].join(":"));
    if (url.host === "api.twitterapi.io") return new Response(null, { status: 410 });
    return Response.json({
      tweets: [{ text: "signal", author: { userName: "alice" }, likeCount: 7 }],
      has_next_page: true,
    });
  };

  assert.deepEqual(await fetchRecentTweets("SOL", "ca"), []);
  process.env.X_SEARCH_ORIGIN = "https://search.example/";
  assert.deepEqual(await fetchRecentTweets("SOL", "ca"), []);
  process.env.X_SEARCH_KEY = "new";
  const results = await fetchRecentTweets("SOL", "ca");
  assert.equal(results[0]?.handle, "alice");
  assert.equal(results[0]?.engagement, 7);
  assert.deepEqual(await fetchRecentTweets("SOL", "ca"), results);
  process.env.X_SEARCH_ORIGIN = "http://insecure.example";
  assert.deepEqual(await fetchRecentTweets("SOL", "other"), []);
  delete process.env.X_SEARCH_ORIGIN;
  assert.deepEqual(await fetchRecentTweets("SOL", "other"), []);
  assert.deepEqual(calls, [
    "api.twitterapi.io:legacy:error",
    "search.example:new:error",
  ]);
});
