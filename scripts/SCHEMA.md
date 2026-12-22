# Person record schema (JSON array of these objects)

{
  "id": "kebab-case-unique-id",          // e.g. "amory-houghton-1812". Use the FIXED IDs below for junction people.
  "name": "Full Name",                    // as commonly known, incl. Jr./Sr.
  "nickname": "Jamie",                    // optional
  "maidenName": "Kinnicutt",              // optional, for women born with another surname
  "sex": "M" | "F" | "U",
  "birth": { "date": "1812-08-05", "place": "Bolton, Massachusetts, USA" },  // date may be "1812", "c. 1812", "1812-08"
  "death": { "date": "...", "place": "...", "burial": "Hope Cemetery, Corning, NY" },
  "living": false,                        // true only if probably still living
  "father": "id-or-null",
  "mother": "id-or-null",
  "spouses": [{ "id": "spouse-id", "married": "1836-01-05", "place": "...", "note": "" }],
  "occupation": "Glass manufacturer",
  "notable": true,                        // has a Wikipedia article or significant public role
  "tags": ["politician","business","military","diplomat","clergy","author","philanthropist","immigrant","founder","art","education","law","medicine"],
  "roles": ["U.S. Representative from New York (1987–2005)", "..."],  // offices/titles held
  "bio": "2–6 sentence narrative, factual, sourced.",
  "events": [{ "date": "1851", "place": "Somerville, MA", "text": "Founded Union Glass Company" }],
  "sources": [{ "title": "Wikipedia: Amory Houghton", "url": "https://...", "type": "wiki|census|vital|obituary|grave|newspaper|book|genealogy|other", "note": "what it supports" }],
  "confidence": "confirmed" | "probable" | "possible" | "family-story",  // overall confidence in identity + parentage
  "notes": "uncertainties, conflicting sources, research leads"
}

Rules: only real, sourced facts. Every person needs >=1 source with a URL where possible. Mark guesses with lower confidence and explain in notes. Never invent dates.
