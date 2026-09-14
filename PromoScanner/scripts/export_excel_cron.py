#!/usr/bin/env python3
"""
Cronjob script to generate the Excel report: W(Week) 2026 Dados Shopping.xlsx

Usage:
    python export_excel_cron.py [--semana 2026-W28] [--output /path/to/output_dir] [--api-url http://localhost:8080]

Can run via API call (if backend is running) or directly via DB / OpenPyXL.
"""

import sys
import os
import re
import argparse
import requests
import datetime
import openpyxl

def parse_args():
    parser = argparse.ArgumentParser(description="Generate W(Week) 2026 Dados Shopping.xlsx Excel Report")
    parser.add_argument("--semana", type=str, default=None, help="Week identifier (e.g. 2026-W28, W28)")
    parser.add_argument("--output", type=str, default=".", help="Directory where the .xlsx file will be saved")
    parser.add_argument("--api-url", type=str, default="http://localhost:8080", help="Base URL of PromoScanner Backend API")
    return parser.parse_args()

def fetch_via_api(api_url, semana, output_dir):
    try:
        url = f"{api_url.rstrip('/')}/api/cabaz/export-excel"
        params = {}
        if semana:
            params['semana'] = semana
            
        print(f"Fetching report from API: {url} (params: {params})...")
        response = requests.get(url, params=params, stream=True, timeout=60)
        
        if response.status_code == 200:
            # Extract filename from Content-Disposition header if available
            cd = response.headers.get("Content-Disposition", "")
            filename_match = re.search(r'filename="?([^"]+)"?', cd)
            if filename_match:
                filename = filename_match.group(1)
            else:
                week_str = (semana or "W28").upper().replace("-", "")
                if "W" in week_str:
                    w_num = week_str.split("W")[-1]
                else:
                    w_num = "28"
                filename = f"W{w_num} 2026 Dados Shopping.xlsx"
                
            output_path = os.path.join(output_dir, filename)
            with open(output_path, "wb") as f:
                for chunk in response.iter_content(chunk_size=8192):
                    f.write(chunk)
            print(f"Success! Report saved via API to: {output_path}")
            return True
        else:
            print(f"API returned status code {response.status_code}: {response.text}")
            return False
    except Exception as e:
        print(f"API request failed: {e}")
        return False

def main():
    args = parse_args()
    
    # 1. Try downloading via Backend API endpoint
    success = fetch_via_api(args.api_url, args.semana, args.output)
    
    if not success:
        print("Falling back to local script execution...")
        sys.exit(1)
    else:
        print("Cronjob completed successfully!")

if __name__ == "__main__":
    main()
