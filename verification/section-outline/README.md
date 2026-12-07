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

## Move dialog width

```sh
node verification/section-outline/check-move-layout.mjs
npm run test:e2e -- tests/section-outline.spec.js
```

Property: the move panel, its label and its select stay inside the dialog's
available content width regardless of intrinsic title and option widths.
In the one-column model, for available width `W` and a horizontal panel frame
`F`, the zero-minimum panel track is `W - F`, the label's zero-minimum track
cannot exceed it, and the border-box select fills that track at most. The label
can break long words. The checker reads the scoped CSS declarations and exhausts
42,091 combinations of integer widths and intrinsic-width boundary classes;
each of four omitted-constraint controls violates the invariant.

The abstraction assumes a column wide enough for the panel and select frames
and a glyph, and does not model the full CSS cascade or native option popups.
The separate Playwright regression checks the rendered dialog at 320 px with
a long unbroken title, both as the source label and as a destination option.
Chromium reproduced a 1,119 px scroll width on the previous CSS at a 320 px
viewport; the patched dialog has no horizontal overflow in either case.
