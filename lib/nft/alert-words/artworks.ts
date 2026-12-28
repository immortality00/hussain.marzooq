import { cut, dubaiTime } from "@/lib/watch-message";
import { FREE_MUTEZ } from "../mint-fields";
import { priceText } from "../purchase";
import { TEZOS_CONTRACTS } from "../tezos-contracts";
import { artwork, count, onceSelling, record, startSentence, text, type ContractEvent, type Told, type WatchAlertContext } from "./context";

// What changed on an artwork, in his words. The changes one step makes are told together: a mint with its price, a
// listing with its commercial rights, a closed edition with the listing it took off.

const HISTORY_TEXT_MAX = 120;

/** The text an artwork's history entry holds: bytes, sent as hex. */
export function decodeHistoryText(hex: unknown): string {
  if (typeof hex !== "string" || !/^(?:[0-9a-f]{2})*$/i.test(hex)) return "";
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i += 1) bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  const decoded = new TextDecoder("utf-8").decode(bytes);
  return cut(decoded.replace(/[\u0000-\u001f\u007f]/g, " "), HISTORY_TEXT_MAX);
}

const MINUTE_MS = 60_000;

type Listing = { title: string; when: string };

/** A listing: how the title says it, and when and how many can be bought. `once`: what must happen first, else "".
 * `single`: a 1/1, which needs no limit. */
function listing(event: ContractEvent, once: string, single = false): Listing {
  const payload = record(event.payload);
  const price = count(payload.price);
  const free = price <= FREE_MUTEZ;
  const start = text(payload.start);
  const later = start !== "" && Date.parse(start) > Date.parse(event.timestamp) + MINUTE_MS;
  const from = later ? ` from ${dubaiTime(start)}` : once ? "" : " now";
  const until = text(payload.end) ? `, until ${dubaiTime(text(payload.end))}` : "";
  const most = count(payload.max_per_wallet);
  const limit = !most || single ? "" : most === 1 ? ", one per wallet" : `, up to ${most} copies per wallet`;
  const title = free ? (later ? "will be free to collect" : "is free to collect") : `${later ? "goes" : "is"} on sale for ${priceText(price)}`;
  const terms = `${from}${until}${limit}`;
  return { title, when: `Collectors can ${free ? "take" : "buy"} it${terms}${terms && once ? "," : ""}${once}.` };
}

const rightsPrice = (event: ContractEvent | undefined) =>
  event ? ` Its commercial rights are for sale too, for ${priceText(count(record(event.payload).price))}.` : "";

function minted(event: ContractEvent, name: string, once: string, listed: ContractEvent | undefined, rights: ContractEvent | undefined): Told {
  const payload = record(event.payload);
  const cap = count(payload.cap);
  const edition = cap === 1 ? "a 1/1" : cap > 1 ? `an edition of ${cap}` : `an open edition until ${dubaiTime(text(payload.mint_end))}`;
  if (listed) {
    const sale = listing(listed, once, cap === 1);
    return { title: `${name} is minted and ${sale.title.replace(/^is /, "")}`, text: `It's ${edition}. ${sale.when}${rightsPrice(rights)}` };
  }
  // His own sale is bound by it, through whichever contract; a collector may resell at any price.
  const floor = count(payload.floor);
  const rightsFloor = typeof payload.commercial_floor === "string" ? `, or its commercial rights for less than ${priceText(count(payload.commercial_floor))}` : "";
  const least =
    floor <= FREE_MUTEZ ? "You can give it away for free." : `You can never sell ${cap === 1 ? "it" : "a copy"} for less than ${priceText(floor)}${rightsFloor}.`;
  return { title: `${name} is minted`, text: `It's ${edition}. It isn't on sale yet. ${least}` };
}

function closed(event: ContractEvent, name: string): Told {
  if (event.tag === "retired") return { title: `${name} is retired`, text: "Its copies were destroyed before any was sold, so it can never be sold." };
  const burned = count(record(event.payload).burned);
  const destroyed = burned === 0 ? "" : burned === 1 ? " The unsold copy was destroyed." : ` The ${burned} unsold copies were destroyed.`;
  return { title: `The edition of ${name} is closed`, text: `No more copies can be sold.${destroyed}` };
}

/** One change on its own. */
function change(event: ContractEvent, name: string, once: string): Told {
  const payload = record(event.payload);
  switch (event.tag) {
    case "sale_set": {
      const sale = listing(event, once);
      return { title: `${name} ${sale.title}`, text: sale.when };
    }
    case "sale_paused":
      return payload.paused === true
        ? { title: `The sale of ${name} is paused`, text: "Nobody can buy it until you resume it." }
        : { title: `${name} is back on sale`, text: `Collectors can buy it again${once}.` };
    case "sale_removed":
      return { title: `${name} is no longer on sale`, text: "Nobody can buy it until you put it on sale again." };
    case "commercial_price_set":
      return {
        title: `Rights of ${name} for sale: ${priceText(count(payload.price))}`,
        text: "Whoever buys it can add its commercial rights, at once or later.",
      };
    case "commercial_price_removed":
      return { title: `Rights of ${name} no longer for sale`, text: "Nobody can buy its commercial rights until you put them on sale again." };
    case "history_added": {
      const link = text(payload.uri);
      return { title: `New history entry for ${name}`, text: `“${decodeHistoryText(payload.text)}”${link ? ` (${link})` : ""}` };
    }
    case "royalty_set": {
      const percent = `${count(payload.royalty) / 100}%`;
      return { title: `Offer royalty for ${name}: ${percent}`, text: `When a collector accepts an offer on your site, ${percent} of the price goes to you.` };
    }
    default:
      return closed(event, name);
  }
}

/** Everything one check found about one artwork, oldest first. */
export function tellArtwork(tokenId: string, events: ContractEvent[], ctx: WatchAlertContext): Told {
  const name = startSentence(artwork(ctx, tokenId));
  const once = onceSelling(ctx, TEZOS_CONTRACTS.sale);
  let left = [...events];
  /** The one event with this tag, when there is exactly one: changed twice, each change is told. */
  const take = (tag: string) => {
    const found = left.filter((event) => event.tag === tag);
    if (found.length !== 1) return undefined;
    left = left.filter((event) => event !== found[0]);
    return found[0];
  };

  const told: Told[] = [];
  const mint = take("registered");
  const end = take("retired") ?? take("closed");
  if (mint) told.push(minted(mint, name, once, take("sale_set"), take("commercial_price_set")));
  if (end) {
    // Closing or retiring takes its listing off in the same approval: the end says it.
    take("sale_removed");
    take("commercial_price_removed");
    told.push(closed(end, name));
  }
  const listed = left.filter((event) => event.tag === "sale_set").length === 1 ? take("sale_set") : undefined;
  if (listed) {
    const sale = listing(listed, once);
    told.push({ title: `${name} ${sale.title}`, text: `${sale.when}${rightsPrice(take("commercial_price_set"))}` });
  }
  const off = take("sale_removed");
  if (off) {
    const both = take("commercial_price_removed");
    told.push({
      title: `${name} is no longer on sale`,
      text: both ? "Nobody can buy it or its commercial rights until you put them on sale again." : "Nobody can buy it until you put it on sale again.",
    });
  }
  told.push(...left.map((event) => change(event, name, once)));

  if (told.length === 1) return told[0]!;
  const text = told.map((one) => `${one.title}. ${one.text}`).join(" ");
  return { title: `${name}: ${told.length} changes`, text, line: text };
}
