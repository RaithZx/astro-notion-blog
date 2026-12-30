# Ligadu — Domain Context

## Glossary

**Member**
A user with a Clerk account. Membership is free. Members can read all articles in full and receive article notifications by email.

**Anonymous User**
A visitor with no Clerk account, not recognized as a Known Crawler. Sees article titles, excerpts, and featured images. Body content is blocked by the ContentGate.

**Known Crawler**
A search-engine bot allowed to read full articles: Googlebot or Bingbot, and no others. AI bots are deliberately excluded: the search bots of ChatGPT and Perplexity (OAI-SearchBot, PerplexityBot) may crawl the site but get the same preview as an Anonymous User, and training bots (GPTBot, ClaudeBot, etc.) are refused in `robots.txt`. Detected by user agent (`isKnownCrawler()` in `blog-helpers.ts`). Exempt from the ContentGate: receives full body content like a Member, but none of the Member-only UI (share sidebar, ads, reading progress bar). Not a security boundary — UA spoofing can defeat it — so it exists only to keep articles indexable, never to gate anything that requires real access control. See [ADR 0003](docs/adr/0003-crawler-exempt-from-content-gate.md).

**ContentGate**
The hard wall shown to Anonymous Users (excluding Known Crawlers) on article pages. Renders title + excerpt + Clerk signup/sign-in prompt. No body content is sent in the HTML response for anonymous, non-crawler requests.

**Article Notification**
An email sent to Members when a new article is published: featured image, title, excerpt, a teaser of up to 100 words, and a link to the article. Sent by `ligadu-backoffice`. Not a newsletter — there is no separate signup, but every email has a one-click unsubscribe handled by Resend.

**"Fika Ligadu" Banner**
A conversion touchpoint for Anonymous Users. Contains a value proposition and a single button that opens the Clerk sign-in/sign-up modal. Appears on the homepage and in the footer. No email input.

**Newsletter** _(retired concept)_
Previously a separate email subscription system backed by `/api/subscribe`. Removed. The concept no longer exists in this product. All references should be deleted.

## Conversion flow

```
Anonymous User
  → reads article title + excerpt
  → hits ContentGate  →  Clerk modal  →  Member
  → OR sees "Fika Ligadu" banner on homepage/footer  →  Clerk modal  →  Member
```

## Auth

- Auth provider: Clerk (`@clerk/astro` v3)
- Sign-in and sign-up share one modal entry point (`Clerk.openSignIn({})`)
- Clerk's built-in UI has the sign-up toggle — no separate sign-up button needed in the nav
- All elements with class `ligadu-open-sign-in` trigger `Clerk.openSignIn({})` (wired globally in Layout.astro)

## Article Notifications

A daily GitHub Action in `ligadu-backoffice` calls `/api/cron/notify`, which picks the oldest post with an empty `NotifiedAt` in Notion, confirms it is live on ligadu.com, and sends one Resend broadcast. Before sending it makes the Resend contact list match Clerk: it adds new Members, moves changed email addresses (keeping any unsubscribe), and removes contacts with no Clerk account. Email copy lives in the `email` section of `src/locales/ui-strings.md` and reaches the backoffice through `/email-strings.json`.
