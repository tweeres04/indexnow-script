# IndexNow Sitemap Submission Script

A Node.js/TypeScript script that fetches URLs from your sitemap(s) and submits them to IndexNow for faster search engine indexing.

## Setup

1. Install dependencies:
   ```bash
   npm install
   ```

2. Generate IndexNow keys for each site:
   ```bash
   uuidgen | tr '[:upper:]' '[:lower:]'
   ```

3. Host the key file on each domain:
   - Create a file at `https://yoursite.com/{your-key}.txt` containing just the key
   - The file must be publicly accessible (no login required)

4. Create your config file:
   ```bash
   cp config.example.yaml config.yaml
   ```

5. Edit `config.yaml` with your site(s):
   ```yaml
   sites:
     - sitemapUrl: https://yoursite.com/sitemap.xml
       key: your-indexnow-key-here
     
     - sitemapUrl: https://anothersite.com/sitemap.xml
       key: another-indexnow-key
   ```

## Usage

Run the script:
```bash
npm run submit
```

Or with `npx`:
```bash
npx tsx src/index.ts
```

## Features

- Supports multiple sites in one config
- Automatically handles sitemap index files (sitemaps pointing to other sitemaps)
- Batches URLs into groups of 10,000 (IndexNow's max per request)
- Logs progress and errors for each site
- Comment out sites with `#` to skip them temporarily

## Config format

```yaml
sites:
  # Active site
  - sitemapUrl: https://example.com/sitemap.xml
    key: your-indexnow-key-here

  # Commented out - will be skipped
  # - sitemapUrl: https://other-site.com/sitemap.xml
  #   key: other-key
```

## How it works

1. Loads `config.yaml` from the project root
2. For each site:
   - Fetches the sitemap XML
   - Detects sitemap index files and recursively fetches child sitemaps
   - Extracts all `<loc>` URLs
   - Submits URLs in batches to `https://api.indexnow.org/indexnow`
3. Logs results (URL count, HTTP responses, errors)

## HTTP response codes

- **200**: URLs submitted successfully
- **202**: URLs received, key validation pending (normal for first submission)
- **400**: Bad request (check URL encoding and key format)
- **422**: Unprocessable entity (key file may be missing or URLs don't match domain)
- **429**: Rate limited (too many requests, wait and retry)

## Requirements

- Node.js 18+ (for built-in `fetch`)
- Your IndexNow key file must be publicly accessible at `https://yourdomain.com/{key}.txt`
