# Publish TeamForge to GitHub

This guide assumes the GitHub account is `abdullah-asaad-sa` and suggests the repository name `teamforge`.

## 1. Create the empty repository

1. Open https://github.com/new while signed in.
2. Set **Repository name** to `teamforge`.
3. Choose **Public** for a portfolio showcase, or **Private** if you are not ready to share the source.
4. Do not initialize the repository with a README, `.gitignore`, or license. Those files are already included in this project.
5. Create the repository.

**License decision:** This project currently has no `LICENSE` file. A public repository can be viewed, but without an explicit license you should not tell others that they have permission to reuse, modify, or redistribute the code. Choose and add a license only after confirming you have the rights to license all included project content.

## 2. Extract the prepared archive

Extract `TeamForge-v1.0.0-publication-prep.zip`. Open a terminal in the extracted `teamforge` folder (the folder that contains `package.json`).

## 3. Initialize Git and push

```bash
git init -b main
git add .
git status --short
git commit -m "chore: prepare TeamForge v1.0.0 for publication"
git remote add origin https://github.com/abdullah-asaad-sa/teamforge.git
git push -u origin main
```

Before committing, review `git status --short`. The `.env` file, local uploads, dependencies, build output, and test artifacts are ignored. Keep local credentials in `.env`; commit only `.env.example` with development placeholders.

If Git asks for your author identity, configure your preferred Git name and verified email using `git config --global user.name` and `git config --global user.email`.

## 4. Check GitHub Actions

After the push, open the repository's **Actions** tab. The workflow runs build, unit, integration/security, Docker smoke, and browser end-to-end checks. The first browser run downloads Chromium and can take longer than ordinary CI steps. If the browser journey fails, the workflow attempts to upload Playwright traces as an artifact.

A successful push is not proof that CI passed. Wait for the workflow result and investigate any failed job before describing the repository as fully verified.
