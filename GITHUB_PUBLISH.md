# Publish To GitHub

This project is ready to publish as a public GitHub repository. The current machine does not have `git` or `gh` available in PATH, so install Git first or add it to PATH before running the commands below.

## 1. Install Git

Download Git for Windows:

```text
https://git-scm.com/download/win
```

During installation, choose the option that adds Git to PATH.

After installation, open a new terminal and verify:

```powershell
git --version
```

## 2. Create A GitHub Repository

On GitHub:

1. Open `https://github.com/new`.
2. Repository name: for example `idea-web`.
3. Visibility: choose `Public`.
4. Do not add README, `.gitignore`, or license on GitHub, because this project already has them.
5. Create repository.

## 3. Initialize And Commit

Run these commands in the project folder:

```powershell
git init
git add .
git commit -m "Initial open source release"
```

## 4. Connect Remote Repository

Replace `YOUR_NAME` and `idea-web` with your GitHub account and repository name:

```powershell
git branch -M main
git remote add origin https://github.com/YOUR_NAME/idea-web.git
git push -u origin main
```

## 5. Optional: Use GitHub CLI

If you install GitHub CLI:

```powershell
gh auth login
gh repo create idea-web --public --source . --remote origin --push
```

## Privacy Checklist

Before pushing:

- Run a secret scan if possible.
- Confirm `.env` is not staged.
- Confirm no personal screenshots are inside the repository.
- Confirm README does not include personal names, local machine paths, phone numbers, API keys, or account IDs.

Useful command:

```powershell
git status --short
```
