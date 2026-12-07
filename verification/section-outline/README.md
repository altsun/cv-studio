# Section outline move verification

```sh
node verification/section-outline/check-move.mjs
npm test
npm run test:e2e -- tests/section-outline.spec.js
```

The browser uses `planSectionMove` directly. Property: for a valid move,
the selected section lands at the requested **final index**, every other
section is preserved in relative order, and open sections follow their
original identity (the moved section is also opened). Invalid or unchanged
positions return no plan, so they create no history entry. Search returns
original indices and does not collapse equal section names.

A bounded executable oracle uses an independent piecewise index mapping, not
the splice implementation. It checks every source/destination including one
out-of-range value on each end, every open/closed mask, and every list length
0–7. It checks uniqueness and exact positions and that the input is unchanged.
Result: **16,894 states matched**; two deliberately wrong variants (rotated
permutation and dropped open-state) both failed. Search checks use fictional
names. This finite model does not prove browser focus, storage, or layout;
the Playwright specs separately cover moving, restore/undo/redo, locating a
section, and adjacent-button gaps at 320, 390 and 414 px.
