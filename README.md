# ReelLife river map — scheduled Namsen build

Amplify runs `python3 full_map.py --refresh`. It builds the original interactive Namsen map from the historical catch and beat-label exports at ReelLife, then refreshes recent seasons from Elveguiden. It writes the map and its two JavaScript data files to `dist/`. The archive host must remain accessible during the build. The deployed browser reads the map data from Amplify.

For a like-for-like comparison with WordPress, run `python3 full_map.py` without the refresh flag. To use downloaded copies of both archive files, add `--archive-dir /path/to/exports`. The full map includes the heatmap metrics, labelled markers, beat sidebar and tips, multi-select filters, saved filters and favourites, Best Beat Finder, Top Beats, Trophy Board, Season Flow, Season Health and mobile sheets.

## First deployment
1. Extract the ZIP and commit its contents at the root of your GitHub repository. Include `infra/`, `data/` and `web/`.
2. Connect the branch to Amplify Hosting using an Amazon Linux build image with Python 3.9+ and outbound HTTPS. Keep the build specification in the repository. Amplify publishes `dist/`.
3. Check the first build log for the season totals and the final “Full beat map” line. Open the deployed map, select a season and check a beat you know.
4. In AWS CloudFormation, in the **same account and region** as Amplify, create a stack with **Upload a template file** and select `infra/schedule.yml`. Set AppId to the Amplify app ID, Branch to the connected branch, and accept the IAM role creation. Creating this stack enables the cron job. No long-lived AWS key or webhook URL is stored in GitHub.
5. Default refresh time is **06:15 Europe/Oslo daily**. Change CronExpression on the stack to adjust it. Builds consume Amplify build minutes. Check Amplify deployment history after the first scheduled run. Scheduler retries failures to start jobs; an unsuccessful build is visible in Amplify. To stop future scheduled builds, delete the schedule stack.

AWS CLI equivalent (run from the repository root, substituting your own values):
```
aws cloudformation deploy --template-file infra/schedule.yml --stack-name reellife-namsen-refresh --parameter-overrides AppId=YOUR_APP_ID Branch=main --capabilities CAPABILITY_IAM --region YOUR_REGION
```

## Local operation
Run `py full_map.py --refresh` on Windows or `python3 full_map.py --refresh` on Linux/macOS. Windows may need `py -m pip install tzdata` for Europe/Oslo. Serve locally with `py -m http.server 8000 --directory dist` and open http://localhost:8000/. The separate `build.py` entry point continues to build the reduced summary explorer.

## Data coverage and failure behaviour
* Earlier seasons remain as recorded in the seed. Every build fully re-fetches the seed's final year (initially 2026) and every subsequent season up to the current Oslo calendar year. A new season therefore keeps the previous season's completed catches. Repeated deployments do not append duplicate counts. An empty new season is valid.
* Uses the collector's latest-catches endpoint with all species, all equipment, all boat settings and stable ID ordering. Drops removed records and no-catch reports. River-wide records outside the 64 mapped beat IDs are counted in the build log and excluded from the map. Names and positions for these 64 beats come from the original toolkit.
* Each page is checked against source totals, page number, river, season and unique catch IDs. Failed requests retry with backoff. Incomplete responses fail the build before publishing. Each run reads the live register, so legitimate corrections can change totals. The static site serves individual public catch fields for client-side filtering, charts and ranking. Visitors can download those fields. The build excludes angler and rower names, profile objects, contact details and free-text catch descriptions.
* Archived environmental measurements are retained for matching IDs at the same beat and date. Newly added catches carry the core register fields and time-of-day period where available. Weather, NVE, moon and tide measurements for new dates require a separate enrichment source. Windows spreadsheet and PowerPoint reports are independent.
