import { describe, expect, test } from "vitest";
import { checksStoppedEmail, inquiryAlert, removalAlert, reviewAlert, signInRefusedAlert, watchAlert } from "@/lib/server/alert-emails";

const BASE = "https://hussain.art";

describe("admin alert emails", () => {
  test("use the visitor emails' layout and carry a plain-text version", () => {
    for (const email of [
      inquiryAlert({ id: "i1", name: "Sara", email: "sara@example.com", message: "Hi", serviceName: null, category: null }, BASE),
      reviewAlert({ id: "r1", name: "Lina", email: "lina@example.com", review: "Beautiful.", rating: 4, about: null }, BASE),
      removalAlert({ personName: "Omar", slug: "omar", email: "omar@example.com", reason: "Please hide." }, BASE),
      signInRefusedAlert({ device: "Windows · Chrome", reason: "rejected", url: "/admin/alerts?alert=a1" }, BASE),
    ]) {
      expect(email.html).toContain("/brand/signature-white.png");
      expect(email.html).toContain("border:1px solid #ffffff;border-radius:999px");
      expect(email.html).toContain("Hussain.Art — Dubai based, available worldwide.");
      expect(email.text.length).toBeGreaterThan(20);
    }
  });

  test("an inquiry keeps its subject, shows the visitor and the message, and links to that inquiry in admin", () => {
    const email = inquiryAlert(
      { id: "66a1b2c3d4e5f60718293a4b", name: "Sara", email: "sara@example.com", message: "A wedding film.\nMarch, Dubai.", serviceName: "Wedding Film", category: "videography" },
      BASE
    );
    expect(email.subject).toBe("New inquiry from Sara");
    expect(email.html).toContain("Sara · sara@example.com");
    expect(email.html).toContain("Service: Wedding Film · Category: videography");
    expect(email.html).toContain("white-space:pre-line\">A wedding film.\nMarch, Dubai.</p>");
    expect(email.html).toContain('href="https://hussain.art/admin/inquiries?open=66a1b2c3d4e5f60718293a4b"');
    expect(email.text).toContain("A wedding film.\nMarch, Dubai.");
    expect(email.text).toContain("Open the inquiry: https://hussain.art/admin/inquiries?open=66a1b2c3d4e5f60718293a4b");
  });

  test("what a visitor typed is escaped, never markup", () => {
    const email = inquiryAlert(
      { id: "i1", name: '<img src=x onerror="alert(1)">', email: "a@b.co", message: "<script>alert(1)</script>", serviceName: null, category: null },
      BASE
    );
    expect(email.html).not.toContain("<script>");
    expect(email.html).not.toContain("<img src=x");
    expect(email.html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
  });

  test("a review shows its stars, a removal request links the profile, a refused sign-in says why", () => {
    const review = reviewAlert({ id: "66a1b2c3d4e5f60718293a4c", name: "Lina", email: "l@x.co", review: "Yes.", rating: 4, about: "Wedding" }, BASE);
    expect(review.html).toContain("★★★★☆");
    expect(review.html).toContain('href="https://hussain.art/admin/testimonials?review=66a1b2c3d4e5f60718293a4c"');
    expect(review.subject).toBe("New review from Lina");
    expect(review.text).toContain("It shows on your site once you approve it.");
    const removal = removalAlert({ personName: "", slug: "omar a", email: "o@x.co", reason: "Hide." }, BASE);
    expect(removal.subject).toBe("Removal request for omar a");
    expect(removal.html).toContain('href="https://hussain.art/people/omar%20a"');
    const blocked = signInRefusedAlert({ device: "Mac · Safari", reason: "wrong-number", url: "/admin/alerts" }, BASE);
    expect(blocked.subject).toBe("Sign-in blocked: Mac · Safari");
    expect(blocked.text).toContain("Mac · Safari had your password, but the wrong number was picked. Not you? Change your password now.");
  });

  test("the email for stopped checks says what it means, where to look first, and opens the checks' page", () => {
    const email = checksStoppedEmail();
    expect(email.subject).toBe("Your site's checks have stopped");
    expect(email.text).toBe(
      [
        "Your site's checks have stopped",
        "They haven't run for about an hour. Until they work again, nothing tells you about sales, offers, votes on your contracts, or problems with your site.",
        "First open hussain.art. If it doesn't open, your site is down, and Netlify says why. If it opens, the page below shows what stopped the checks.",
        "You get a message when they work again.",
        "Open the checks in Netlify: https://app.netlify.com/projects/hussain-marzooq/functions/watch",
        "—\nHussain.Art — Dubai based, available worldwide.",
      ].join("\n\n")
    );
    expect(email.html).toContain('href="https://app.netlify.com/projects/hussain-marzooq/functions/watch"');
  });

  test("a watch alert prints every address it names, each under its own words", () => {
    const email = watchAlert(
      {
        title: "An outside contract can sell your art",
        body: "x",
        lines: ["One.", "Two."],
        links: [
          { lead: "The operation on TzKT:", href: "https://shadownet.tzkt.io/oo1" },
          { lead: "The contract on TzKT:", href: "https://shadownet.tzkt.io/KT1" },
        ],
        url: "/admin/alerts?alert=a1",
      },
      BASE
    );
    expect(email.text).toContain("The operation on TzKT: https://shadownet.tzkt.io/oo1\n\nThe contract on TzKT: https://shadownet.tzkt.io/KT1");
    expect(email.html).toContain('href="https://shadownet.tzkt.io/KT1"');
    expect(email.text).toContain("Open in admin: https://hussain.art/admin/alerts?alert=a1");
  });
});
