import {
  INDEXNOW_ENDPOINT,
  INDEXNOW_KEY,
  LIVE_ORIGIN,
  indexNowAnswer,
  indexNowBody,
  indexNowKeyUrl,
  sitemapLocs,
} from "@/lib/indexnow";

/**
 * Sends every address in the live sitemap to IndexNow (see lib/indexnow.ts). For a domain move or a
 * large change only — IndexNow asks for changed pages, not the same list again. Dry run unless given
 * --send: `npm run indexnow -- --send`.
 */
const send = process.argv.includes("--send");

const keyFile = await fetch(indexNowKeyUrl(), { redirect: "manual" });
if (!keyFile.ok || (await keyFile.text()).trim() !== INDEXNOW_KEY) {
  console.error(`The key file ${indexNowKeyUrl()} isn't live yet (answered ${keyFile.status}). Deploy first.`);
  process.exit(1);
}

const sitemap = await fetch(`${LIVE_ORIGIN}/sitemap.xml`);
if (!sitemap.ok) {
  console.error(`The sitemap answered ${sitemap.status}.`);
  process.exit(1);
}
const body = indexNowBody(sitemapLocs(await sitemap.text()));
console.log(`${body.urlList.length} addresses in the live sitemap.`);

if (!send) {
  console.log("Dry run: nothing sent. Add -- --send to submit.");
  process.exit();
}

const answer = await fetch(INDEXNOW_ENDPOINT, {
  method: "POST",
  headers: { "Content-Type": "application/json; charset=utf-8" },
  body: JSON.stringify(body),
});
console.log(`IndexNow answered ${answer.status}: ${indexNowAnswer(answer.status)}`);
process.exit(answer.ok ? 0 : 1);
