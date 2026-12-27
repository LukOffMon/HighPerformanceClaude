# Marketing

| Job | Tool | Call |
|---|---|---|
| Why a site does not rank on Google | SEO Audit | skill `seo-audit` |
| Get cited by ChatGPT, Perplexity, AI Overviews | AI SEO | skill `ai-seo` |
| What to publish and why | Content Strategy | skill `content-strategy` |
| Prices, tiers, packaging | Pricing | skill `pricing` |
| Page copy, conversion, emails, launch | Marketing Skills | `copywriting`, `cro`, `emails`, `launch` |
| Audit live ad accounts | Claude Ads | skill `ads`, or `ads-google`, `ads-meta`, `ads-tiktok` |
| Text sounds like AI | Humanizer | skill `humanizer`, last step |
| What people say about a topic now | Last 30 Days | skill `last30days` |

SEO Audit, AI SEO, Content Strategy and Pricing are four of the skills inside the Marketing Skills plugin. Other plugins may ship skills with the same name: use the `marketing-skills:` one.

## Order for a new product
`product-marketing` (context the other skills reuse), then `last30days` or `customer-research`, `pricing`, `copywriting`, `seo-audit`, and `humanizer` on the final text.

## Limits
- Claude Ads: work from exports or read-only access. Changing budgets, launching or pausing needs a yes for each change.
- Last 30 Days: some sources use API keys, and some can use the login cookies of the user's browser. Start with the sources that need neither, and ask before any cookie use.
- Never invent metrics, reviews or testimonials. Mark estimates as estimates.
