# Article rewrite brief: simple English, people-first quality

Owner's request (2026-12-08): every article in very simple, understandable English, high quality for readers, in line with international
writing standards and Google AdSense, no thin content, and written so readers feel inspired, amazed and keen to keep reading.

Research behind it:
- Google, "Creating helpful, reliable, people-first content": write for people, show real knowledge, no padding made for search engines.
- AdSense programme policies: no low-value or copied content; every page must add real value.
- Plain-language guidance (WCAG 3.1.5, US/state plain-language standards): grade 8 or lower for general readers,
  sentences of about 15 to 20 words and never more than 25, paragraphs of about 70 words.
- Google link best practices: descriptive link text that says where the link goes.

Measured before the rewrite: 663 articles, 4.56 million words, median 7,180 words, median reading grade 17 (university level).

## Who reads it
Curious people of all ages around the world, many reading English as a second language. A 13-year-old should understand every sentence.

## Language
- Reading grade 7 to 8 (Flesch-Kincaid). Sentences average 12 to 16 words; none over 25 words.
- Paragraphs of 2 to 4 sentences, under about 70 words.
- Everyday words: "use" not "utilise", "about" not "approximately", "live" not "inhabit", "eat" not "consume", "help" not "facilitate".
- A scientific term is allowed when the reader needs it, explained in plain words the first time ("its rumen, a special stomach that ...").
- Active voice, concrete nouns, real numbers in place of vague words.
- British or American spelling: keep whichever the article already uses.
- Cut every AI tell: "not merely X but Y", "it is not just ... it is ...", "testament to", "tapestry", "symphony", "delve", "remarkable"
  used as filler, "in the heart of", stacked em dashes, groups of three used for rhythm, one-line dramatic closers, rhetorical
  questions in a row, sales language, "in conclusion".
- No em dashes or en dashes in the prose. Use a full stop, comma, colon or brackets. Write number ranges in words: "2 to 3 metres".

## Human voice (owner's request: it must read as written by a person)
Apply the humanizer skill: read `/home/mclean/.claude/skills/humanizer/SKILL.md` before the first article and follow its
26 patterns (Wikipedia's "Signs of AI writing", same as github.com/blader/humanizer). It is the main standard. Then run the
stop-slop quick checks (github.com/hardikpandya/stop-slop) as a second pass:
- No throat-clearing ("Here's the thing", "It turns out", "The truth is", "When it comes to", "It's worth noting").
- No "not X, it's Y" contrasts. State Y.
- Cut filler adverbs (really, just, truly, genuinely, simply, actually, deeply, incredibly, remarkably). Keep an adverb
  that carries a fact ("rarely seen", "mostly at night").
- No line that sounds like a pull-quote or a poster. No dramatic one-line paragraph after a fact.
- Vary rhythm: three sentences in a row of the same length is a tell. Mix short and medium sentences.
- Two items often beat three. Use a list of three only when there are three real things.
- Put the reader in the scene with "you" where it fits ("If you visit in May, you can hear ...").
- Passive voice is fine when the actor is unknown or unimportant ("It was first described in 1835").
Seen in the first rewrites and still to avoid (the owner's editor reads for these):
- Poster lines at the end of a paragraph: "People saw the birds as losses on a ledger." / "The result was breeding failure that
  nobody could see and, at first, nobody understood." / "The national emblem was within one bad decade of vanishing."
  Say the fact plainly: "Eagles began to fail at breeding, and at first nobody knew why."
- Staged run-ups: "Three forces drove X to the edge. Each was serious alone, and together they left it no way out."
  Write: "Three things pushed X toward extinction, and all three hit at the same time."
- Loose time words: "Fifty years ago" for 1963 is wrong. Give the year or decade ("In the early 1960s").
- Metaphors that need decoding ("almost a ghost", "a ledger", "a tapestry of life"). Use the plain words.
Score the finished article on stop-slop's five questions (directness, rhythm, trust, authenticity, density; 1 to 10 each).
Revise anything under 40 of 50.
Headings: sentence case ("Physical characteristics"), no "&" (use "and"). Keep "Scientific Classification",
"Sources & Attribution" and "Conclusion" exactly as they are, because the site reads them.
Where the humanizer and this brief disagree, this brief wins (it sets the reading level and the structure).

## Facts: the hard rules
- Keep every fact, number, name, place and date the article gives. Say it more simply.
- Add no new facts, numbers, studies, quotes or claims, except a correction made under the next rule.
- Correct what is wrong (owner approved, 2026-12-08). While you rewrite, note each claim that looks doubtful. Check it with
  WebSearch (mode "standard") against a reliable source: the IUCN Red List, a peer-reviewed paper, a government or park
  agency, a museum or university, or a major reference work. Wikipedia only counts when it cites a source that says the same.
  If a reliable source clearly shows the claim is wrong, write what the source says. If you cannot settle it, keep the general
  point and drop the doubtful detail. Spend at most about 8 searches on one article: check the claims a reader is most likely
  to repeat (conservation status, numbers of animals left, sizes, records, dates, "the only", "the largest").
- The conservation status in the text must match the current IUCN Red List. If it does not, correct the text and log it.
- Search budget (from 2026-12-08, evening): web searches are limited to 200 per session, shared by every agent, refilling at about
  100 an hour. Writers therefore do not search. Write the claims that most need checking under a "## To check" heading in the log,
  most important first, at most 5: the IUCN status (species profiles always), then numbers left, records, dates, "the only",
  "the largest". Give each as the exact sentence from the new article. A separate fact-check pass (notes/factcheck-agent-prompt.md)
  checks them online, corrects the article and marks the log "FACTCHECKED: yes". Until then the rule above still applies:
  drop invented-looking precise claims, and keep the status as content/posts.json has it.
- Remove repetition: if a fact appears in several sections, keep it once, in the section where it belongs.
- Remove claims that look invented and have no named source, especially an unnamed study or team with a precise figure and date
  ("researchers documented a 34% rise in the winter of 2019") or a precise number in a story box. Keep the general, well-known point
  without the made-up precision.
- Quote boxes (`<blockquote class="wu-inspiration">`): keep one only when it has a named speaker and the quote is well documented as
  theirs. Remove quotes with no speaker, quotes credited to "proverb", "field note", an organisation or "(attributed)",
  and quotes often wrongly credited (for example Gandhi's "greatness of a nation" line). If a removed box held a fact, keep the fact in the text.
- Story boxes (`<blockquote class="wu-story">`): keep a scene when it reads as an illustration, and open it so the reader knows it is
  one ("Picture a January morning in ..."). Never present an imagined scene as a real reported event.

## Make it a pleasure to read
- First two sentences: the most surprising true fact from the article, in plain words. No "In this article we will ...".
- Each section opens with its main point, then the detail.
- Keep the "Did you know?" boxes (`wu-funfact`, with the `<strong>` label) where they hold a true, striking fact from the article.
  Rewrite their text simply.
- End the conclusion with one clear takeaway, and, where the article gives one, something the reader can do (visit, report, support, plant).
- No section may become a short stub. If two thin sections say the same thing, merge them under one heading.

## Structure the site depends on (do not break)
- Output is the same HTML fragment format as the input: `<h2>`, `<h3>`, `<p>`, `<ul>`/`<ol>`/`<li>`, `<strong>`, `<em>`, tables,
  figures and blockquotes. No `<html>`, `<body>`, `<h1>`, inline styles or new classes.
- Keep the `<h2>` sections in the same order. Headings may be reworded into plain English, but keep "Scientific Classification",
  "Sources & Attribution" (or the article's own sources heading) and "Conclusion" word for word.
- The Scientific Classification list keeps the exact form `<li><strong>Rank:</strong> Value</li>`.
- Keep every `<figure>` and `<img>` exactly as it is.
- Keep tables, with the same rows and columns. Make the cell text simpler and shorter.
- Keep `<em>` around scientific names.
- Write no links of your own: the build adds links to related Wildlife Universe articles automatically. Leave the
  sources list names as they are, without links, and rewrite its one-line intro simply ("We checked the facts in this article against these public sources:").
- Keep the "Unique & Rare Facts" or similar section when the article has one (renamed in sentence case is fine).
- Sources list: keep the general references that fit the article (IUCN Red List, Wikipedia, GBIF, iNaturalist, Encyclopedia
  of Life, ITIS, Plants of the World Online, WoRMS, BirdLife and similar) as plain text. Remove the template lines that name no
  real work ("Nature — research on ...", the UN Convention on Biological Diversity line) unless the article uses them. Add, as
  plain text, each source you used for a correction: publisher, title and year, for example
  "IUCN Red List: Canis simensis, assessed 2023".

## Template sections (most profiles and many posts were made from a few shared templates)
- Neighbouring template sections often cover the same ground: "Ecological interaction", "Interaction with wildlife",
  "Role in ecosystem", "Environmental importance" (plants); "Interaction with environment", "Interaction with other
  animals/species", "Ecological importance" (animals, birds); "Threats and conservation" and "IUCN Red List analysis".
  Keep each fact once, in the section where it fits best. If a section is left with less than about 120 words, merge it
  into its neighbour (keep the order of the rest) and log the merge.
- A heading may say what the section is about for this species or place, in sentence case: "Insects, birds and fungi
  that live on oaks" for "Interaction with wildlife"; "When to go to the Serengeti" for "The best time to visit";
  "How geladas spend the day" for "Daily life and activity cycle". This makes the page read as written for its subject
  and not from a template. Keep "Scientific Classification", "Sources & Attribution" and "Conclusion" word for word.
- Travel posts ("Introduction: An immersive welcome", "The destination at a glance", "Why this place stands out" ...):
  drop the "An immersive welcome" style labels; use plain headings about the place.

## Travel and story posts about a species that has its own profile
Many Tourism and Conservation posts (gorilla trekking, polar bears in Churchill, moose watching ...) sit next to a full
species profile on the site. Keep the biology in the post to what a visitor or reader of that story needs (a short paragraph),
and spend the words on the post's own subject: where, when and how to see the animal responsibly, costs and rules, or the
conservation story. The build links the species name to the profile, so the reader can go deeper there.

## Length
No word target. Remove padding and repetition and keep every fact. Expect most articles to end up at 40 to 60% of their old length.
An article that ends up under 1,200 words is reported, not padded.

## Log (one file per article)
Write `notes/rewrite-log/<slug>.md` with: the checker's words and grade line, the stop-slop score, each correction
(old claim, new claim, source and URL), each doubtful claim you could not settle, each number you removed and why, each box
removed or reframed, and the current IUCN category if it differs from the article's old one. Keep it short; plain lines.
End the log with the card and search text, one line each, written in the same simple, human voice:
    META description: <the most interesting true fact plus what the article covers; one or two whole sentences, 155 characters or fewer>
    META excerpt: <one or two whole sentences that make someone want to read on; 170 characters or fewer>
    META iucn: <CR|EN|VU|NT|LC|DD|EX|EW>   (only when the current Red List category differs from posts.json)
    META title: <new title>                (only when the old title is broken, such as lowercase or ungrammatical)
No dashes, no "Discover", "Explore" or "Learn" openers, no AI-tell words. Example for the narwhal:
    META description: The narwhal's spiral tusk is a tooth that can grow 3 metres long. See how this Arctic whale dives under sea ice and what threatens it.
The site copies these lines into content/posts.json with tools/apply-meta.py (writers never edit posts.json).

## Checks after each rewrite
- Same `<h2>` list (except merges, reported); classification list parses; images and tables kept.
- Every number in the old article is in the new one, or its removal is reported (repetition, or an invented-looking claim).
- Reading grade 8 or lower; longest sentence 25 words or fewer.
- No em or en dashes in the prose; AI-tell count under the checker's limit; the log file exists.
- The site builds, and the article page renders with no errors.
