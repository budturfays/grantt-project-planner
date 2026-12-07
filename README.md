# Grantt Project Planner

Grantt is a browser-based Gantt chart and project schedule planner. Build a work breakdown structure (WBS), link tasks, and track planned and actual progress. Use it for construction, engineering, product launches, or any project with interdependent work.

Grantt คือเว็บแอปวางแผนและติดตามโครงการด้วย Gantt Chart ใช้จัดลำดับงาน กำหนดงานที่ต้องทำก่อนหรือหลัง และดูว่างานจริงเดินตามแผนหรือไม่ ใช้ได้กับโครงการหลายประเภท เช่น งานก่อสร้าง งานระบบ งานพัฒนาผลิตภัณฑ์ และงานเปิดตัวสินค้า

## Screenshot / ภาพตัวอย่าง

![Grantt Project Planner split view showing a sample project's task grid, Gantt timeline, progress curve, and Lookahead](docs/grantt-split-view.jpg)

## Features / ความสามารถ

| Feature | วิธีใช้ |
| --- | --- |
| **Gantt and task grid** | เลือกมุมมอง Split, Grid หรือ Timeline จัดงานหลักและงานย่อยด้วย WBS และแก้วันที่หรือ Work Days ในตาราง |
| **Dependencies and calendars** | กำหนด FS, SS, FF หรือ SF พร้อม lead/lag แล้วตั้งวันทำงานและวันหยุดของโครงการ |
| **Schedule analysis** | ใช้ Critical Path และ Total Float ตรวจงานสำคัญ ลองเลื่อนงานใน What-if และเปรียบเทียบกับ Baseline หรือ Revision |
| **Progress tracking** | ดู Planned เทียบกับ Actual ใน S-Curve ใช้ Variance ตรวจงานที่ตามแผนไม่ทัน และใช้ Lookahead ดูงานใกล้ถึงกำหนด |
| **Files and reports** | นำเข้า Excel (.xlsx, .xlsm) ส่งออกแผนเป็น PDF หรือ PNG และดาวน์โหลดรายงาน HTML |
| **Example and templates** | เริ่มจากโครงการตัวอย่างหรือเลือกแม่แบบ Ductwork installation, Piping installation หรือ Testing & commissioning แล้วปรับให้ตรงกับงาน |

## Run locally / เปิดในเครื่อง

Install Node.js with npm and Python 3. จากนั้นรันคำสั่งนี้ในโฟลเดอร์โปรเจกต์

```sh
npm ci
npm run build
python -m http.server 8080 --directory dist
```

Open [http://localhost:8080](http://localhost:8080). The app opens with an example schedule. Use **More → New from template** to start from a built-in schedule template.

การแก้แผนจะบันทึกในเบราว์เซอร์บนเครื่องที่ใช้งาน หากต้องการแก้แผนต่อจากไฟล์ Excel ที่นำเข้า ให้ส่งออกสมุดงานอัปเดตเก็บไว้

Team Sync and hosted report links require the Worker backend, host request authentication, and a storage binding named `BUCKET`. โหมดรันบนเครื่องใช้จัดแผนและดาวน์โหลดรายงาน HTML ได้

### Excel export / ส่งออก Excel

You can import an existing workbook and export the updated workbook. A schedule started in the app uses a separate `dist/schedule-template.xlsx` asset for Excel export, and the S-Curve Excel report uses `dist/curve-report.xlsx`. The public repository omits these two workbook assets.

แผนที่เริ่มในแอปต้องมีไฟล์แม่แบบ Excel และรายงาน S-Curve แบบ Excel ต้องมีไฟล์แม่แบบรายงานตามตำแหน่งด้านบน ส่วนการส่งออก PDF และ PNG ใช้จากหน้าแอปได้

## Source layout / โครงสร้างซอร์ส

| Path | Role |
| --- | --- |
| `dist/` | App entry point, styles, and scheduling modules |
| `src/` | React controls and chart export |
| `worker/` | Worker entry point for asset delivery, Team Sync, and report links |
| `scripts/` | Build the UI bundle and worker |
