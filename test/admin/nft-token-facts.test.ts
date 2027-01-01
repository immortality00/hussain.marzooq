// @vitest-environment jsdom
import { createElement } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import { NftTokenFacts } from "@/app/admin/(protected)/media/components/nft/NftTokenFacts";
import type { NftOnchain } from "@/app/admin/(protected)/media/lib/types";
import type { MintRecord } from "@/lib/nft/mint-fields";

const onchain = { tokenId: 0, network: "mainnet", contract: "KT1", operationHash: "oo1", metadataUri: "ipfs://bafkreix" } as NftOnchain;
const artifact = (mimeType: string) => ({ artifact: { cid: "bafybeiabc", mimeType } }) as unknown as MintRecord["files"];
const show = (mint: Partial<MintRecord>) =>
  render(createElement(NftTokenFacts, { onchain, chain: null, mint: { name: "Happy New Year", description: "Typed on the site", files: artifact("image/jpeg"), ...mint } as MintRecord }));

afterEach(cleanup);

describe("a minted artwork's own words in the admin", () => {
  test("are the token's, tags included, as marketplaces show them", () => {
    show({ description: "Every work is a decision — …\n\nHappy New Year 2027", tags: ["Interactive NFT", "NFT"] });
    expect(screen.getByText("Token name").nextElementSibling?.textContent).toBe("Happy New Year");
    expect(screen.getByText("Token description").nextElementSibling?.textContent).toBe("Every work is a decision — …\n\nHappy New Year 2027");
    expect(screen.getByText("Token tags").nextElementSibling?.textContent).toBe("Interactive NFT, NFT");
  });

  test("aren't shown until they are known: the site's own text never stands in for them", () => {
    show({});
    expect(screen.queryByText("Token description")).toBeNull();
    expect(screen.queryByText("Typed on the site")).toBeNull();
  });

  test("leave out what the token doesn't have", () => {
    show({ description: "", tags: [] });
    expect(screen.getByText("Token name")).toBeTruthy();
    expect(screen.queryByText("Token description")).toBeNull();
    expect(screen.queryByText("Token tags")).toBeNull();
  });
});

describe("the very file that was minted", () => {
  test("opens from the panel, for his own copy", () => {
    show({});
    expect(screen.getByText("Original").getAttribute("href")).toBe("https://gateway.pinata.cloud/ipfs/bafybeiabc");
  });

  test("but not for an interactive artwork, whose page the gateway doesn't show", () => {
    show({ files: artifact("application/x-directory") });
    expect(screen.queryByText("Original")).toBeNull();
  });
});
