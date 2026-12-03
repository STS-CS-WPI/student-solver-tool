# Deploying on sts.cs.wpi.edu

by Mina Boktor

> [!WARNING]
> Please read this whole file before attempting to deploy.

Before the first deployment, [make the GHCR package public](../.github/ci-setup.md) so images can be pulled without credentials.

## Steps

- Make sure you have sudo access. Please ask someone with sudo privileges to run this command: `sudo usermod -aG sudo <your username>`
- After logging in, cd to `/opt/sts`. This is where the repo is cloned to, and all deploy commands will need to be ran from this directory.
- Create or update `/opt/sts/.env` using the instructions in [`.env.example`](../.env.example).

  Periodically, you will need to rotate the Microsoft Entra Id API keys.
  The app will not work without these (no one will be able to sign in).
  They expire anywhere from 6 months to 2 years.
  Ask the coordinator for these.
  You will need to redeploy/restart the app in order of this to take effect.

Now, you will need to add your user to the `docker` and `deploysts` groups in order to have the proper permissions to run the deploy scripts.
Run the following commands:

```bash
sudo usermod -aG docker $USER
sudo usermod -aG deploysts $USER
```

You might need to sign out and sign back in to the server.

The deploy script is in `./deploy`. Run `./deploy/deploy.sh -h` to see options.

- Run `./deploy/deploy.sh` to deploy the latest `origin/main` commit using its runner and migrator images from GitHub Container Registry.
  Select a release tag or full commit SHA with `./deploy/deploy.sh --ref <release-tag>` or `./deploy/deploy.sh --ref <full-commit-sha>`.
  The script checks out the selected commit and pulls its SHA-tagged images.
  If either image is unavailable, deployment stops before backup or migrations. Wait for both Docker jobs to pass and rerun.
  The script briefly stops the running app and archives the entire `sts_sqlite` volume, including the database and profile photos,
  to `/home/backups/sts-data.<timestamp>.tar.gz`. It restarts the previously running container before migrations, even if the backup fails.
  Backup failures stop deployment; files ending in `.partial` are incomplete and must not be restored.
  The archive is readable only by root because it contains private user data.
  `/home/backups/` is a special directory that is backed up twice a day, and backups are kept for 60 days.
  If you wish to skip backing up the database and photos before deployment, you can run the deploy script with the `--no-backup` flag.

Database migrations remain applied when deploying an older release.

The deploy script runs off of git. If you get a message along the lines of 'fatal: detected dubious ownership in repository at /opt/sts',
run the following command: `git config --global --add safe.directory /opt/sts`

## Restore a backup

Stop `sts` before restoring. Replace the contents of the `sts_sqlite` Docker volume with the contents of one completed
`sts-data.<timestamp>.tar.gz` archive, then start the app with a version compatible with that database schema.
Restore the whole archive together; do not merge it into existing data, which could leave stale SQLite journal files or mismatched photos.
Older `prod.db.<timestamp>` backups contain only the database and cannot restore photos.

## Helpful commands

- To deploy with Compose directly, check out the selected commit and set `STS_IMAGE_TAG` to its full SHA. These commands do not back up the database.

```bash
export STS_IMAGE_TAG=<full-commit-sha>
docker compose --profile migrate pull sts sts-migrate
docker compose --profile migrate run --rm --pull never sts-migrate
docker compose up -d --no-build
```

- To display application logs, run:

```bash
STS_IMAGE_TAG="$(git rev-parse HEAD)" docker compose logs -f sts
```

- To copy the live db somewhere, you can run this command:

```bash
docker cp sts-sts-1:/data/prod.db /tmp/prod.db
```

This will copy the prod db into `/tmp/prod.db`.
You can then copy the database to your local computer by running something like this from your local project directory:

> [!WARNING]
> This will replace your current dev.db if it exists. Only run this command if your are absolutely sure.
> You can also change the destination path to something else if you wish.

```bash
scp <your username>@sts.cs.wpi.edu:/tmp/prod.db ./prisma/dev.db
```
