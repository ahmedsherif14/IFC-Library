# Data snapshot (read-only copy)

These files are a **snapshot** of the IFC Library's database, taken from the live artifact on claude.ai.
The live data is **not** here: the app reads and writes it in the artifact's own storage on claude.ai.
Editing these files changes nothing in the app. Claude refreshes the snapshot when asked
("refresh the data snapshot in the repo").

| File | What it holds |
|---|---|
| projects.json | projects |
| models.json | models and their versions (each version points to its IFC file by `assetId`) |
| comments.json | review comments, threads, pins |
| views.json | saved views |
| sets.json | search and selection sets |
| coords.json | coordination models |
| sheets.json | PDF sheets (each points to its PDF by asset id) |
| looks.json | colour / appearance profiles |
| tests.json | the in-app test checklist: results, your notes, Claude's replies, planned items |
| checks.json, rates.json, ifcsettings.json | empty at the time of the snapshot |

Not included: the uploaded files themselves (21 files, about 100 MB: the IFC models stored as compressed text,
PDF sheets and comment images). They stay in the artifact's file storage on claude.ai; download a model from the
app (model ⋯ → version → Download).
