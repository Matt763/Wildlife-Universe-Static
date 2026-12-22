You are a careful browser operator in Microsoft Edge, signed in to my Cloudflare account. Task: add Cloudflare edge protection (free plan only) in front of the two form APIs of wildlifeuniverse.org. Change nothing else. Never print secrets. If anything asks for payment or a plan upgrade, stop and tell me.

Facts: the zone wildlifeuniverse.org is on the Free plan. The newsletter API answers at api-news.wildlifeuniverse.org and the comments/reactions API at api-engage.wildlifeuniverse.org (Workers custom domains, orange cloud). The website is www.wildlifeuniverse.org. The old workers.dev addresses are switched off. Both APIs already check a Turnstile token on sign-up and comment posting and have their own limits.

1. Security, WAF, Rate limiting rules. The free plan allows ONE rule. Create it:
   - Name: api write limit
   - Expression (edit as expression): (http.host in {"api-news.wildlifeuniverse.org" "api-engage.wildlifeuniverse.org"} and http.request.method eq "POST")
   - Characteristics: IP. Rate: 20 requests per 1 minute (if the free plan only offers 10 seconds or 1 minute periods, choose 1 minute).
   - Action: Block, duration 10 minutes (or the longest the plan allows). Save and deploy.
2. Security, WAF, Custom rules (the free plan allows 5). Create:
   a. Name: api only from the site. Expression: (http.host in {"api-news.wildlifeuniverse.org" "api-engage.wildlifeuniverse.org"} and http.request.method in {"POST" "PUT" "PATCH" "DELETE"} and not http.request.headers["origin"][0] in {"https://www.wildlifeuniverse.org" "https://wildlifeuniverse.org"} and not http.request.uri.path contains "/v1/admin" and not http.request.uri.path eq "/v1/unsubscribe" and not http.request.uri.path contains "/v1/confirm")  Action: Managed Challenge.
      Caution: mail apps send the one-click unsubscribe as a POST with no Origin to api-news /v1/unsubscribe, which is why that path is excluded. Do not block it.
   b. Name: api no scanners. Expression: (http.host in {"api-news.wildlifeuniverse.org" "api-engage.wildlifeuniverse.org"} and http.user_agent eq "") Action: Block.
3. Security, Bots: turn Bot Fight Mode ON only if I say yes after you tell me this: it may show a challenge to some automated tools such as RSS readers, and the site's rss.xml, sitemap.xml and robots.txt must stay readable by search engines. Ask me first.
4. Verify without posting anything real: from the browser address bar open https://api-engage.wildlifeuniverse.org/v1 (should show {"ok":true,...}); open https://www.wildlifeuniverse.org/newsletter/ and confirm the form box still renders. Do NOT submit forms.
5. Report: each rule's name, expression, action, and that it is deployed; anything you could not do on the free plan; the exact next step. No secrets.
