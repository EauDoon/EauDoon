# Verify a detached publication

A recipient can restore the [November 30 handoff](publication/handoff.json) and check a saved reader with Node.js 22 or later. To check where its cited source bytes came from, also supply Git and a local clone of each listed project. Neither operation needs the publisher's catalog, proposal, packets or network access.

## Receive the reader

Get the standalone [recipient.mjs](../scripts/recipient.mjs) from a trusted checkout. Copy it and the handoff JSON into an empty directory. Retain the expected bundle SHA-256 from a trusted source separately from the file being checked. A new hash calculated from an untrusted delivery establishes only that delivery's current bytes.

For the checked-in example, run these commands in the receiving directory:

```sh
PIN=48dbca130e4d4227af1049c80e38c994cb7d0f42493b2a148668c942134a9942
node recipient.mjs inspect handoff.json "$PIN"
node recipient.mjs restore handoff.json "$PIN" reader.html
node recipient.mjs verify handoff.json "$PIN" reader.html
```

`inspect` checks the complete bundle and embedded HTML, then lists each required project, commit, README blob, source and packet digest. `restore` publishes a complete reader to a new filename. `verify` compares an existing file byte for byte. All three report `sourceAudit: "not-run"`. The example restores 12,637 bytes with SHA-256 `9050917d481a028c05a0615e8d6bdd197d5668449d149648434c47bf2c659a6c`. Open the verified file in your browser to read the edition.

## Check the historical source

Obtain each project through a source you trust. Supply its local repository root or bare repository directory. The current branch and working files can differ from the historical edition. For the example:

```sh
node recipient.mjs audit handoff.json "$PIN" reader.html \
  cold-read /path/to/cold-read \
  llms-txt-personal-site /path/to/llms-txt-personal-site \
  operator-labs /path/to/operator-labs
```

For every expected project, `audit` checks that the revision identifies a commit and that the commit's root tree maps `README.md` to the declared regular-file blob. It reads the raw Git object, checks its size, Git blob ID and original-byte SHA-256, then recomputes each referenced line-range digest using the packet format's LF normalization. Git replacements, checkout filters and fetching are disabled. The example returns three projects, fifteen distinct ranges and `sourceAudit: "verified"`.

A missing historical object requires a complete local copy of the source history. A different README entry means that the commit maps to different evidence. Check the project mapping and the publisher's capture. A changed reader can be recovered with `restore` to a fresh filename. A wrong bundle pin requires the original delivery or a separately authenticated replacement pin. Failed verification returns a nonzero status. The tool never opens the HTML and leaves an existing destination intact.

## Make a handoff

Use the [publisher verification example](PUBLICATION.md#reproduce-the-published-example) with the same edition, approval, packet pins and original README files. Change `verify` to `handoff` and replace the existing reader filename with a new bundle filename. This reruns the strict eligibility and claim checks before writing anything.

```sh
node scripts/publication.mjs handoff EDITION ED-SHA PROPOSAL PROPOSAL-SHA NEW.json PACKET PACKET-SHA README
```

Append one packet, digest and README triple per additional project. Retain the returned `bundleDigest` for the recipient. The bundle contains the same reader bytes as the 2.3 build, the publication fingerprints, and a manifest of commit, blob, source, packet and passage identities. The checked-in handoff contains the real three-project edition. Synthetic input and altered READMEs are used only in the regression tests. The handoff omits original README text, local paths and publisher files. Limits are 8 MiB per bundle and 1 MiB per reader or original README.

The external pin fixes which publication the recipient accepts. The Git audit ties the cited bytes to the supplied historical Git objects. Reviewers still judge what those lines support. Publisher identity, repository ownership and current public visibility require independent evidence. To replay the approval and public-eligibility decisions themselves, use the [full publication workflow](PUBLICATION.md) and its original inputs.

If you receive a replacement edition, [compare the changes and apply an accepted correction](CORRECTIONS.md) using both handoffs and their original edition files.
