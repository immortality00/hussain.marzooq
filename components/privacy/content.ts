import { SITE_EMAIL } from "@/lib/site-emails";
import { SKY_ARTWORKS } from "@/lib/sky/artworks";

export type PrivacySectionContent = { heading: string; body: string[] };

export type Processor = { name: string; purpose: string; data: string };

export const PRIVACY_SECTIONS: PrivacySectionContent[] = [
  {
    heading: "What this site collects",
    body: [
      "Nothing is collected until you send it. Browsing the work — photography, film, NFT, dance, writing — requires no account, and there is no advertising or profiling on this site.",
      "The booking form collects your name, email, message, and the service or category you picked, so the enquiry can be answered. It also sends where your visit came from — the name of the site that linked here (never the page), the first page you opened, any campaign tags in that link — and your answer to “How did you find me?” if you give one. These stay in your browser tab and leave it only when you send the form.",
      "A review submitted from the testimonials page collects your name, email, an optional description of who you are, an optional city, your rating, the review text, and any photos you upload. Reviews are published only after approval, and only with the consent you tick when submitting. Your email is never published.",
      "Subscribing to the blog collects your email address. It is added to the list only after you confirm it from the email that arrives, and every post email carries a link to unsubscribe.",
      "A private client gallery sets one cookie in your browser when you enter its password, so the gallery stays open while you use it. A password-protected profile page works the same way. Neither cookie carries personal data, and neither is used for tracking.",
    ],
  },
  {
    heading: "How long it is kept",
    body: [
      "Enquiries and reviews are kept in the site's database for as long as they are useful for the work — an enquiry as a record of the project, a review as long as it is published.",
      `A blog sign-up waits 24 hours for confirmation, then leaves the site's database. A confirmed address is kept by Resend, with the date it was confirmed, while you stay subscribed. Unsubscribing stops every post email at once; to have the address deleted too, write to ${SITE_EMAIL.privacy}.`,
      "Photos attached to a review that is never submitted are deleted when you close the form. Photos in a published review live in Cloudinary alongside it.",
      "Analytics counts are aggregate pageview numbers with no visitor record behind them, so there is nothing tied to you to delete.",
    ],
  },
  {
    heading: "Analytics",
    body: [
      "Visits are counted with GoatCounter, which is cookieless and stores no personal data and no cross-site identifier. It records the page, the referring site, and coarse browser information. There is no Google Analytics, no advertising pixel, and no tracking that follows you to other sites — which is also why this site shows no cookie banner.",
    ],
  },
  {
    heading: "Embedded content",
    body: [
      "Some pages embed content served by other companies: an OpenStreetMap map on the testimonials page, YouTube (in no-cookie mode) and Vimeo players where a film is hosted there, and Instagram posts on the dancing page. When one of those loads, that company receives your IP address and can set its own cookies under its own privacy policy. Nothing on this site sends them your name, email, or anything you have typed.",
      "The preview images on the web development page are not loaded from a third party by your browser, so nothing tracks you through them.",
    ],
  },
  {
    heading: "Collecting an NFT",
    body: [
      "An NFT minted on this site is bought in your own wallet. The site never sees your keys, and keeps no record of who bought.",
      "A purchase is a transaction on the Tezos blockchain, public and permanent: your wallet address, the artwork, the amount and the time can be seen by anyone, and no one — this site included — can remove them.",
      "To make it, your browser talks to a Tezos node (the Tezos Foundation's, or TzKT's when that one doesn't answer), and to your wallet through Beacon's relay servers, or WalletConnect for a phone wallet. They see your IP address; what passes between your wallet and this site is encrypted. Your wallet has its own privacy policy. The site reads the blockchain through TzKT from its own server, and the artworks' files are kept on IPFS through Pinata.",
      "When you connect a wallet, its public address and which of these artworks it held are kept in your browser, so the page can show what you own at once; Disconnect removes both. To find them, the site asks the blockchain about that address from its own server and keeps nothing. An artwork's history and its resale listings come from TzKT and from objkt's public index of Tezos marketplaces, read by the site's server.",
      "Before you send a copy to someone, the site checks their address against the blockchain from its own server, to catch a mistyped address or a lookalike of one you have sent to. Both addresses are public on the chain; nothing is kept.",
      "Your cart (which artworks, how many copies, with or without commercial rights) is kept in this browser only. At checkout the site reads those artworks' current sale from the blockchain from its own server; nothing about the cart is kept.",
      "Buying a collector's listing here goes through objkt's own marketplace contract: your wallet pays the listed price to it, and it pays the seller, objkt's fee and the artist's royalty. Accepting an offer someone made on objkt works the same way: its contract takes your copy, sends it to them and pays you. Before your wallet opens, the site reads the listing or the offer from the blockchain from its own server; nothing is kept.",
      "An offer is a transaction too: your tez waits on the artist's own offers contract until the offer is accepted, declined or withdrawn, or you take it back once it expires. Your wallet address, the amount and when it ends are public on the blockchain, like a purchase. The offers on an artwork, and its history, are read from the blockchain by the site's server, which keeps a copy so the pages can show them at once: nothing in it that isn't already public on the blockchain.",
    ],
  },
  {
    heading: "Celestial Dance and Happy New Year",
    body: [
      "These two artworks show each viewer their own sky; in “Happy New Year” it stands over a landmark of their own country. Wherever one of them is shown — here, on a marketplace, on a screen in a gallery — it asks this site for the weather, every half hour or so while it is on screen, and sends the device's time zone. From your connection, as every website can, or from that time zone, the site works out roughly where you are, to the nearest town, and answers with the weather there. It keeps nothing about you and sets no cookie.",
      "The weather comes from the public reports of airports and weather stations and from a satellite that sees lightning, read for the whole world at once, so none of them is told where you are. For clouds too high for an airport's report, and wherever no airport is near, the site asks MET Norway for the forecast of a square about 50 km wide, and never says who it is for.",
      "Your hour, the sun and the moon are worked out on your own device, and so are the landmark and the language of “Happy New Year”. Your touch never leaves it.",
      "Weather data: the US National Weather Service; MET Norway (CC BY 4.0); contains modified EUMETSAT Meteosat data (CC BY 4.0).",
    ],
  },
  {
    heading: "Your choices",
    body: [
      `You can ask for your enquiry or review to be corrected or deleted, ask for a published review to be taken down, or ask what is held about you. Write to ${SITE_EMAIL.privacy} and it will be handled.`,
      "If you appear in the work and want your profile page made private or removed, the request form on your profile page goes straight to the same place.",
    ],
  },
];

export const PROCESSORS: Processor[] = [
  {
    name: "MongoDB Atlas",
    purpose: "Database hosting — enquiries, reviews, and site content.",
    data: "Everything you submit through a form on this site.",
  },
  {
    name: "Cloudinary",
    purpose: "Image and video hosting and delivery.",
    data: "Photos and films, including any photo you attach to a review.",
  },
  {
    name: "Netlify",
    purpose: `Web hosting and delivery. Works out roughly where the viewers of ${SKY_ARTWORKS} are, for their weather.`,
    data: "Standard server logs, including your IP address.",
  },
  {
    name: "Resend",
    purpose: "Sends the notification email when a form is submitted, and the blog's confirmation and new-post emails. Keeps the blog subscriber list.",
    data: "The name, email, message, and where the enquiry came from, on a form submission; a subscriber's email address and confirmation date.",
  },
  {
    name: "Apple iCloud Mail",
    purpose: "Receives email sent to the @hussain.art addresses, including those notifications.",
    data: "Anything you write to those addresses, and the name, email, message, and where the enquiry came from, on a form submission.",
  },
  {
    name: "GoatCounter",
    purpose: "Cookieless visit counting.",
    data: "Page visited, referring site, coarse browser information. No cookie, no identifier.",
  },
  {
    name: "OpenStreetMap",
    purpose: "The map embedded on the testimonials page.",
    data: "Your IP address, when that map loads.",
  },
  {
    name: "YouTube (no-cookie) and Vimeo",
    purpose: "Video players for films hosted there.",
    data: "Your IP address, when a player loads.",
  },
  {
    name: "Instagram",
    purpose: "Post embeds on the dancing page.",
    data: "Your IP address, when an embed loads.",
  },
  {
    name: "Tezos nodes (Tezos Foundation, TzKT)",
    purpose: "Read the artist's contracts and check a purchase before your wallet opens. Your wallet then sends it through its own node.",
    data: "Your IP address, your wallet address and the purchase.",
  },
  {
    name: "Beacon relay servers",
    purpose: "Carry messages between this site and your wallet when you connect one.",
    data: "Your IP address. The messages are encrypted.",
  },
  {
    name: "WalletConnect (Reown)",
    purpose: "Pairs a phone wallet with this site.",
    data: "Your IP address, this site's address, and the connection's events.",
  },
  {
    name: "Your wallet (Kukai, Temple, Umami, or another)",
    purpose: "Signs a purchase you approve.",
    data: "The purchase, under its own privacy policy.",
  },
  {
    name: "TzKT",
    purpose: "Reads the Tezos blockchain for this site's server.",
    data: "A connected wallet's public address, when the site checks which artworks it owns. Nothing else about you: only the site's server asks this index. Its node is listed above.",
  },
  {
    name: "objkt",
    purpose:
      "Its index of Tezos marketplaces: the resale listings and marketplace history of NFTs minted on this site. Its marketplace contract, when a collector's listing is bought, or an offer made there is accepted, here.",
    data: "Your wallet's public address, on the blockchain, when you buy a collector's listing or accept an offer made on objkt here. Its index is asked only by the site's server.",
  },
  {
    name: "Pinata (IPFS)",
    purpose: "Keeps the files of NFTs minted on this site on IPFS, a public network.",
    data: "The artworks' files and descriptions, which are public. Your IP address, if you open one through its link.",
  },
  {
    name: "MET Norway, EUMETSAT and the US National Weather Service",
    purpose: `The weather in ${SKY_ARTWORKS}.`,
    data: "Nothing about you: only the site's server asks them. MET Norway is asked about a square about 50 km wide.",
  },
];
