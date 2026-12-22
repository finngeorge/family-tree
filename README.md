# The Houghton George Family Tree

An interactive, sourced family archive covering the Houghton, Kinnicutt, George and allied families. It's a static site served by GitHub Pages, with no build server.

## Views
- **Tree**: pan and zoom through ancestors above and descendants below. Click a card for its profile, double-click to re-center.
- **Fan**: radial ancestor chart, up to 12 generations, colored by family line.
- **Notables**: politicians, diplomats, founders and others, filterable by category.
- **Timeline**: lifespans on one axis, with wars and migrations shaded.
- **Archive**: every cited source, grouped by record type, with the people it documents.
- **Research**: brick walls (missing parents) and links that still need confirming.

Anyone can open their own card and click **This is me**. Every relationship ("your 3rd cousin twice removed") is then worked out from their position. The choice is saved in their browser.

## Privacy
Living people appear publicly as "Living". Their details are AES-256-GCM encrypted in `data/living.enc` and decrypted in the browser with the family password (**🔒 Living** button). Raw research and plaintext data stay in `private/` and `research/`, which git ignores.

## Editing
```sh
# edit private/master.json (the full dataset, living people included), then:
node scripts/build.mjs          # writes data/people.json, data/living.enc, data/master.enc
git commit -am "Update tree" && git push

# on a new machine, recover private/master.json from the encrypted backup:
FT_PASSWORD='…' node scripts/build.mjs --restore
```
The password lives in `private/.password`. Never commit it.

Record format: see `scripts/SCHEMA.md`.
