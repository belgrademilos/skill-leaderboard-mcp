# Cite the week

Skill Leaderboard, “Fastest risers,” December 20–27, 2026. https://www.skillleaderboard.com/weekly/2026-12-27 Accessed December 31, 2026. [BibTeX](citation.bib).

## Suggested wording

> Only three agent skill repositories made both top tens by growth rate and net GitHub stars in Skill Leaderboard’s December 20–27 star map. The same three qualified after excluding five estimated baselines.

Credit the calculation as an analysis of [Skill Leaderboard’s star map](https://www.skillleaderboard.com/weekly/2026-12-27#map) and cite the [211-row CSV](https://www.skillleaderboard.com/weekly/2026-12-27/map.csv). The [published top ten](https://www.skillleaderboard.com/weekly/2026-12-27/leaderboard.csv) is ordered by percentage. The map includes the ten leaders plus other growth-eligible repositories with at least 100 net stars. The share is 3 of 10 per list, or 3 common names in a union of 17. The map is a selected subset.

## Reproduce

1. Use Python 3.9 or later. Keep both CSVs in one folder. Run `python3 compare.py` here or `python3 compare.py /path/to/folder` with another Sunday’s two exports. No network access or packages required.
2. Keep the published growth ranks. Sort the same map by net gain, descending. Compare full owner/name pairs for the two ten-row lists. The top ten net gains are distinct. The tenth repository gained 33 more stars than the eleventh. Repeat after removing estimated rows, taking ten from each remaining order.
3. Five of the 211 starting counts were estimated, including growth ranks 6 and 8. Removing all five and refilling both lists leaves the same three names in common. Keep the original ranks for the published list. This sensitivity check applies only to plotted rows.
4. Net stars = ending count − starting count. Growth = 100 × net stars ÷ starting count. Stars measure attention to whole repositories. They cannot establish installations, quality, safety or task success. The [methodology](https://www.skillleaderboard.com/methodology) and profiles can change. Use the frozen edition for historical figures. No third-party code was evaluated.

## Files

Run `shasum -a 256 -c SHA256SUMS` in this folder to verify the [checksums](SHA256SUMS) for all three CSVs, the JSON and both graphics.

- `leaderboard.csv` and `map.csv` are unmodified publication files. `Rank` refers to published growth position, so gaps in the map are expected. Estimated means the starting count was estimated.
- `ranking.json` contains the source metadata, source digests and all plotted repositories. `comparison.csv` is the union of both top tens. In both, `growth_rank` is the published rank, `map_net_rank` is the position within these 211 rows, `start` and `end` are GitHub star counts, `net` is their difference, `growth_pct` is a percent, and `estimated` is a boolean. Tied gains receive the same position. The CSV adds `both_top_tens`.
- `leaderboard.png` and `map.png` are the edition’s original graphics. Screens and posters may display fewer decimal places. `names.txt` is the growth top ten in order.
- Retain attribution and estimate flags when quoting figures. See [site terms](https://www.skillleaderboard.com/terms) and upstream rights before reproducing other material.
