#!/usr/bin/env node
import { readFileSync } from 'fs';
import { join } from 'path';
import { parse as parseYaml } from 'yaml';
import { XMLParser } from 'fast-xml-parser';

interface SiteConfig {
  sitemapUrl: string;
  key: string;
}

interface Config {
  sites: SiteConfig[];
}

interface IndexNowPayload {
  host: string;
  key: string;
  urlList: string[];
}

const INDEXNOW_ENDPOINT = 'https://api.indexnow.org/indexnow';
const MAX_URLS_PER_BATCH = 10000;

async function fetchSitemap(url: string): Promise<string> {
  console.log(`  Fetching sitemap: ${url}`);
  const response = await fetch(url);
  
  if (!response.ok) {
    throw new Error(`Failed to fetch sitemap: ${response.status} ${response.statusText}`);
  }
  
  return await response.text();
}

function parseSitemap(xml: string): { urls: string[]; isSitemapIndex: boolean; childSitemaps: string[] } {
  const parser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: '@_',
  });
  
  const parsed = parser.parse(xml);
  
  // Check if it's a sitemap index
  if (parsed.sitemapindex) {
    const sitemapIndex = parsed.sitemapindex;
    const sitemaps = Array.isArray(sitemapIndex.sitemap) 
      ? sitemapIndex.sitemap 
      : [sitemapIndex.sitemap];
    
    const childSitemaps = sitemaps.map((s: any) => s.loc).filter(Boolean);
    console.log(`  Found sitemap index with ${childSitemaps.length} child sitemaps`);
    
    return {
      urls: [],
      isSitemapIndex: true,
      childSitemaps,
    };
  }
  
  // Regular sitemap with URLs
  if (parsed.urlset) {
    const urlset = parsed.urlset;
    const urlEntries = Array.isArray(urlset.url) ? urlset.url : [urlset.url];
    const urls = urlEntries.map((entry: any) => entry.loc).filter(Boolean);
    
    console.log(`  Found ${urls.length} URLs in sitemap`);
    
    return {
      urls,
      isSitemapIndex: false,
      childSitemaps: [],
    };
  }
  
  throw new Error('Invalid sitemap format: no urlset or sitemapindex found');
}

async function getAllUrlsFromSitemap(sitemapUrl: string): Promise<string[]> {
  const xml = await fetchSitemap(sitemapUrl);
  const { urls, isSitemapIndex, childSitemaps } = parseSitemap(xml);
  
  if (isSitemapIndex) {
    // Recursively fetch all child sitemaps
    const allUrls: string[] = [];
    
    for (const childUrl of childSitemaps) {
      const childUrls = await getAllUrlsFromSitemap(childUrl);
      allUrls.push(...childUrls);
    }
    
    console.log(`  Total URLs from all child sitemaps: ${allUrls.length}`);
    return allUrls;
  }
  
  return urls;
}

function extractHost(url: string): string {
  try {
    const parsed = new URL(url);
    return parsed.host;
  } catch (error) {
    throw new Error(`Invalid URL: ${url}`);
  }
}

function chunkArray<T>(array: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < array.length; i += size) {
    chunks.push(array.slice(i, i + size));
  }
  return chunks;
}

async function submitToIndexNow(payload: IndexNowPayload): Promise<void> {
  const response = await fetch(INDEXNOW_ENDPOINT, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
    },
    body: JSON.stringify(payload),
  });
  
  if (response.status === 200) {
    console.log(`    ✓ Submitted ${payload.urlList.length} URLs successfully (HTTP 200)`);
  } else if (response.status === 202) {
    console.log(`    ✓ Submitted ${payload.urlList.length} URLs, key validation pending (HTTP 202)`);
  } else {
    const text = await response.text();
    throw new Error(`IndexNow API error: ${response.status} ${response.statusText} - ${text}`);
  }
}

async function processSite(site: SiteConfig): Promise<void> {
  console.log(`\nProcessing: ${site.sitemapUrl}`);
  
  try {
    // Fetch and parse sitemap
    const urls = await getAllUrlsFromSitemap(site.sitemapUrl);
    
    if (urls.length === 0) {
      console.log('  No URLs found in sitemap');
      return;
    }
    
    // Extract host from first URL
    const host = extractHost(urls[0]);
    console.log(`  Host: ${host}`);
    console.log(`  Total URLs to submit: ${urls.length}`);
    
    // Split into batches
    const batches = chunkArray(urls, MAX_URLS_PER_BATCH);
    console.log(`  Batches: ${batches.length}`);
    
    // Submit each batch
    for (let i = 0; i < batches.length; i++) {
      console.log(`  Submitting batch ${i + 1}/${batches.length}...`);
      
      const payload: IndexNowPayload = {
        host,
        key: site.key,
        urlList: batches[i],
      };
      
      await submitToIndexNow(payload);
    }
    
    console.log(`  ✓ Successfully submitted all ${urls.length} URLs for ${host}`);
    
  } catch (error) {
    console.error(`  ✗ Error processing ${site.sitemapUrl}:`, error instanceof Error ? error.message : error);
  }
}

async function main() {
  console.log('IndexNow Sitemap Submission Script\n');
  
  try {
    // Load config
    const configPath = join(process.cwd(), 'config.yaml');
    const configFile = readFileSync(configPath, 'utf-8');
    const config: Config = parseYaml(configFile);
    
    if (!config.sites || config.sites.length === 0) {
      console.error('No sites configured in config.yaml');
      process.exit(1);
    }
    
    console.log(`Found ${config.sites.length} site(s) in config\n`);
    
    // Process each site
    for (const site of config.sites) {
      await processSite(site);
    }
    
    console.log('\n✓ All sites processed');
    
  } catch (error) {
    console.error('Fatal error:', error instanceof Error ? error.message : error);
    process.exit(1);
  }
}

main();
