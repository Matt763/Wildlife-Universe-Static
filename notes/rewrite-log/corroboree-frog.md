# corroboree-frog rewrite log (2026-12-08)

Checker: words 9140 -> 6154 (67%), grade 16.4 -> 7.1, avg sentence 13.5 words, 0 sentences over 25 words, AI tells 0 (limit 7), no dashes, 1 number missing (2070, see below), no FAIL.
Length note: above the 40 to 60% the brief expects. The "To study the Corroboree Frog is to engage with ..." questions, the "This article traces" paragraph, poster lines and repeats were cut, but the profile holds many separate facts (sizes, dates, breeding steps, Bd biology, survey history, laws, zoo programmes, park rules); all were kept or softened as listed below.
Stop-slop score: directness 8, rhythm 8, trust 8, authenticity 8, density 8 = 40/50.

IUCN category: not checked (no web search in this pass). posts.json has CR; the text keeps Critically Endangered with a decreasing trend.

## To check
1. "The IUCN Red List lists the southern corroboree frog (Pseudophryne corroboree) as Critically Endangered (CR)."
2. "Recent field surveys suggest there may be fewer than 50 mature adults left in the wild."
3. "They can build some of their alkaloid poisons inside their own bodies, through a series of chemical steps."
4. "By the early 2000s, after Bd had spread through the Snowy Mountains, counts had fallen by an estimated 80 to 90% at most monitored sites."
5. "During the active season, the corroboree frog is active by day."

## Corrections (inside the article, no web source)
- "Eggs are laid terrestrially in autumn" -> "Eggs are laid on land in late summer." The same article gives breeding as January to March (late summer); the autumn line contradicted it.
- IUCN criterion "C2a(i) ... fewer than 250 mature individuals with no subpopulation containing more than 250 individuals": the criterion code and the subpopulation figure were dropped (as far as I know, C2a(i) for Critically Endangered uses 50 per subpopulation, so the line was wrong as written). Kept: "fewer than 250 mature adults, with strong evidence of further decline".

## Doubtful claims not settled (general point kept, detail dropped or softened)
- Toxins "synthesised entirely from scratch", "de novo pumiliotoxin synthesis", "one of only a handful of vertebrates": softened to "can make at least some of its poisons in its own body. Very few animals with backbones are known to do this." As far as I know, Pseudophryne frogs make their own pseudophrynamine alkaloids but take pumiliotoxins from their diet; that also fits the article's own point that captive frogs fed without mites have a different poison mix. Not checked (to check, item 3).
- "the only known vertebrate in Australasia capable of de novo alkaloid synthesis": "only" dropped; the article itself says its Pseudophryne relatives do it too.
- Pumiliotoxin targets "calcium ATPase and ryanodine receptor systems" and self-immunity "through specific modifications to its target proteins": receptor names and mechanism dropped (invented-looking). Kept: the poisons upset how muscle cells control calcium; the frog is not harmed by its own poison.
- Cold tolerance "modifications to membrane lipid composition": mechanism dropped. Kept: it survives near freezing and low oxygen in packed moss.
- "among the very few frog species in the world that are genuinely diurnal" and "Unlike the vast majority of frog species": dropped (poison dart frogs and many others are day-active). Kept: "That is unusual, since most frogs are active at night or at dusk."
- "terrestrial breeding with male parental care ... virtually unique in the Australian fauna" and "rarely seen in anurans": "virtually unique in Australia" dropped (other Australian frogs, such as the hip-pocket frog, care for young). Kept: "This combination is rare among frogs worldwide."
- Male stays with the eggs "throughout their development": "throughout" dropped; development runs into winter, and I could not confirm the male stays that long.
- "Fewer wild individuals of this species exist than almost any other amphibian in the world" and "one of the most effective aposematic warning patterns of any vertebrate in Australia": unsupported rankings, dropped.
- Bd arrived "almost certainly through the international pet trade and via research laboratories using the African clawed frog": softened to "probably". The origin of Bd in Australia is still debated.
- "Fiery Range" as a current site of the southern species (habitat, population and story box): dropped. As far as I know the Fiery Range holds northern corroboree frogs. Kept: Jagungal Wilderness and Kosciuszko National Park. Not checked.
- "Moore, 1953" kept; the initials "J.J." were dropped (I believe the describer was John A. Moore). Not checked.
- Kept but not checked: 25 to 30 mm and 1 to 2 g; above 1,300 m (northern above 1,000 m); sphagnum holds up to 20 times its dry weight; snow April to October; emergence late October or November; breeding January to March; 16 to 38 eggs; floods May to September; tadpoles three to five months; froglets 7 to 10 mm; breeding at three or four years; prey up to 5 to 6 mm; home range a few hundred square metres; cooling from about 35 million years ago; Bd best at 17 to 25°C; 1980s population several hundred to a few thousand; northern species fewer than 200 adults; EPBC Act 1999; Taronga and Tidbinbilla bred thousands; extinction in the wild within one to three decades without help; 2019 and 2020 fires reaching corroboree habitat; adults overwinter in the bog moss (some sources may place them in nearby woodland).

## Numbers removed
- 2070 (the year in an unnamed modelling study): dropped as invented-looking; kept "Models suggest that much of the frog's current habitat could become unsuitable under medium to high emissions."
- Story box: "Tuesday", "three centimetres", "eleven minutes", "twenty metres", "thirty metres", "ten minutes later" (precise details of an imagined scene).
- IUCN "C2a(i)" and the "250 per subpopulation" figure (see corrections).
- Repetition removed: self-made poison (intro, box, diet, evolution, consequences, facts list; now intro, box, diet link and evolution); daytime activity (daily life, box, evolution, facts list; now daily life, box and the "why" in evolution); flood-triggered hatching (environment, reproduction, facts list; now reproduction, with the water link in the bog section); male care (reproduction and facts list; now reproduction); "fewer than 50" (intro, table, IUCN, facts list; now table and IUCN, intro says "a few dozen"); name origin (classification, people section, box; now classification and box); horse damage (four places; now threats and the politics paragraph, with one line in the neighbours section); Bd biology (neighbours, threats, IUCN main threats; now threats).

## Merges and structure
- h2 order kept, no h2 merged. Headings in sentence case: "Habitat and range", "Behaviour and social life", "Daily life and seasons", "Diet and feeding", "Predators, rivals and other neighbours" (was Interaction with Other Animals), "How the frog depends on sphagnum bogs" (was Interaction with Environment), "Why the frog matters" (was Ecological Importance), "The frog and people" (was Human Relationship), "Unique and rare facts".
- Inside "IUCN Red List analysis": the "Main Threats" h3 merged into "Threats and conservation" (its Bd lab trials, no resistance, no landscape treatment, plant changes, slow peat recovery and 2019 and 2020 fires moved there). The "Ecological Consequences" h3 merged into "Why the frog matters" (loss of a chemical lineage, mites and ants, flagship loss, the northern sister species).
- The inline IUCN link in the comparison table was removed (the build adds links); the table keeps its rows and columns with shorter cells.
- Unique facts list rebuilt from facts kept only there: fingerprint-like stripes, 1953 description then decline by the 1980s, peat thousands of years old and carbon, colours kept for life.

## Boxes and scenes
- Quote box "The frog does not drink up the pond in which it lives" (Native American Proverb): removed.
- Aldo Leopold quote box kept (named speaker, from the foreword of A Sand County Almanac, 1949); the dash before the name was removed.
- Story box reframed as an illustration: "Picture a morning in mid-January in Kosciuszko National Park." Precise numbers and "Fiery Range" removed; poster lines "In the wild population, every individual counts" and "a tiny, brilliant piece of a vanishing world" cut.
- Three fact boxes kept with the label "Did you know?" (self-made poison, softened; active by day, "very few in the world" dropped; the name and body paint).

## Other
- British spelling kept (colour, behaviour, metres, programmes, centre).
- Added only plain-word explanations of terms (sphagnum, parotoid glands, nuptial pads, tannins, chytridiomycosis, umbrella species, antechinus, probiotics, thylacine).
- Conclusion ends with the article's own visitor actions (boot-washing stations, closed bog areas) and support for the zoo breeding programmes.
- Sources: plain text. Removed the WWF site-search line and the "Nature: research on Corroboree Frog" search line (template lines naming no real work). Kept IUCN, Wikipedia, GBIF, iNaturalist, Encyclopedia of Life and ITIS.

META description: The southern corroboree frog is smaller than your thumb, and only a few dozen adults may be left. See how it lives in alpine bogs and what threatens it.
META excerpt: Bright black and yellow stripes warn predators that this tiny Australian frog is poisonous. Its bigger enemy is a fungus, and scientists are racing to save it.

## Fact check (2026-12-14)
- IUCN Critically Endangered: confirmed (also NSW and Commonwealth listings). Source: NSW Government, Southern corroboree frog listing, https://www.environment.nsw.gov.au/topics/animals-and-plants/threatened-species/nsw-threatened-species-scientific-committee/determinations/final-determinations/2008-2010/southern-corroboree-frog-pseudophryne-corroboree-critically-endangered-species-listing
- fewer than 50 wild adults: confirmed as the upper limit (AmphibiaWeb says under 50; Wikipedia cites under 30 in 2022). Source: AmphibiaWeb, https://amphibiaweb.org/amazing_amphibians/20130923_Pseudo_corroboree.html. "Fewer than 250" in the IUCN paragraph dropped, not confirmed.
- own alkaloids: reworded to the genus Pseudophryne making pseudophrynamines. Pumiliotoxins come from diet. Source: Journal of Natural Products 2002 (Daly and others), https://pmc.ncbi.nlm.nih.gov/articles/PMC419554
- 80 to 90% fall by early 2000s: detail dropped, no source gives a percentage; chytrid as cause confirmed. Source: 2012 National Recovery Plan, NSW OEH
- active by day: could not be settled, general point kept.
FACTCHECKED: yes
