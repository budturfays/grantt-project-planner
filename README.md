# Grantt Project Planner

[Open Grantt Project Planner](https://grantt-project-planner.vercel.app/)

Grantt is a browser-based Gantt chart and project schedule planner. Build a work breakdown structure (WBS), link tasks, and track planned and actual progress. Use it for construction, engineering, product launches, or any project with interdependent work.

Grantt คือเว็บแอปวางแผนและติดตามโครงการด้วย Gantt Chart ใช้จัดลำดับงาน กำหนดงานที่ต้องทำก่อนหรือหลัง และดูว่างานจริงเดินตามแผนหรือไม่ ใช้ได้กับโครงการหลายประเภท เช่น งานก่อสร้าง งานระบบ งานพัฒนาผลิตภัณฑ์ และงานเปิดตัวสินค้า

## Screenshot / ภาพตัวอย่าง

![Grantt Project Planner split view showing a sample project's task grid, Gantt timeline, progress curve, and Lookahead](docs/grantt-split-view.jpg)

## Features / ความสามารถ

### Build and edit a schedule

- **WBS, phases and milestones** · จัดงานหลักและงานย่อยได้สูงสุด 8 ระดับ ขยายหรือพับทั้งแผนได้ และใช้ Milestone ระบุวันตรวจรับหรือวันส่งมอบ
- **Inline and drag editing** · แก้วันที่ ระยะเวลา และ % Done จากตารางได้โดยตรง หรือลากแถบงานเพื่อเลื่อนและปรับช่วงเวลา พร้อม Undo และ Redo
- **Dependencies and work calendars** · เชื่อมงานแบบ FS, SS, FF หรือ SF พร้อม lead/lag แบบวันทำงานหรือวันปฏิทิน เลือกคำนวณวันเริ่มแบบ Auto หรือกำหนดเองแบบ Manual และตั้งวันหยุดโครงการได้
- **Blank projects, samples and templates** · เริ่มจากแผนเปล่า เปิดตัวอย่างเดือนปัจจุบัน หรือใช้แม่แบบ Ductwork installation, Piping installation และ Testing & commissioning

### Navigate and customize the board

- **Split, Grid and Timeline** · สลับระหว่างตารางกับแผน Gantt, ตารางอย่างเดียว หรือเส้นเวลาอย่างเดียว ปรับความกว้างระหว่างตารางกับกราฟ และเปิด Touch edit สำหรับลากแถบบนจอสัมผัส
- **Zoom and time scale** · เลือกสเกลตั้งแต่ Hours ถึง Years ใช้ Fit Project หรือ Fit Phase เพื่อจับช่วงงานที่ต้องการดู
- **Filters and saved views** · ค้นหาด้วยชื่องานหรือ WBS กรองงานใกล้ถึงกำหนด งานล่าช้า งานวิกฤต หรือ Milestone แล้วบันทึกคอลัมน์ ตัวกรอง ช่วงเวลา และเฟสที่พับไว้เป็นมุมมองบนเบราว์เซอร์
- **Chart colors and layers** · เลือกสีตามเฟสหรือประเภทงาน ใช้ชุดสีสำเร็จรูป และเปิดปิดชื่อบนแถบงาน ลูกศร Dependency หรือ S-Curve overlay

### Analyze changes before committing

- **Critical Path and Total Float** · ดูว่างานใดกำหนดวันจบของโครงการ และงานอื่นมีระยะเผื่อเท่าไร
- **Dependency Trace** · ไล่ดูงานก่อนหน้าและงานถัดไปของงานที่เลือก พร้อมกระโดดไปยังรายการที่เกี่ยวข้อง
- **What-if scheduling** · ทดลองเปลี่ยนวันเริ่ม ระยะเวลา หรือ Predecessor หลายงาน ตรวจผลต่อวันจบและ Milestone แล้วเลือกใช้เฉพาะการเปลี่ยนแปลงที่ต้องการ
- **Revisions and baseline** · บันทึกฉบับแผนพร้อมเหตุผล เปรียบเทียบงานที่เพิ่ม ลบ หรือเปลี่ยน และแสดงช่วงเวลา Baseline บน Gantt

### Track progress and manage work

- **S-Curve and progress history** · บันทึก Actual ตาม Status Date เทียบกับ Planned ทั้งระดับโครงการและเฟส ตรวจย้อนหลังได้ทั้งจากกราฟและตารางน้ำหนักงาน
- **Variance and Lookahead** · กด Variance เพื่อดู % ตามแผนเทียบกับ % จริงของงานที่ตามแผนไม่ทัน โดยขึ้นงาน Critical ก่อน ใช้ Lookahead ดูงานที่จะครบกำหนดใน 14 หรือ 30 วัน งานค้าง และ Milestone
- **Task details and activity history** · ระบุผู้รับผิดชอบ Priority และรายละเอียดงาน แนบไฟล์ แสดงความคิดเห็นผ่านโน้ตบนแผน และตรวจประวัติการแก้ไข
- **Time & Cost** · เปรียบเทียบชั่วโมงประมาณการกับกำลังคนรายสัปดาห์ บันทึกชั่วโมงจริงและค่าแรง แล้วส่งออก Timesheet เป็น CSV

### Save, share and export

- **Browser autosave** · เก็บแผนงานในเบราว์เซอร์บนเครื่องที่ใช้งาน เพื่อกลับมาแก้แผนเดิมได้
- **Team Sync** · สร้างหรือเข้าห้องแชร์ผ่านลิงก์เพื่อซิงก์งาน ความคืบหน้า และ Revision เมื่อเชื่อม backend ของ Grantt หากแก้ข้อมูลเดียวกันพร้อมกันสามารถเก็บฉบับของตัวเองเป็นห้องแยกได้
- **Excel import and export** · นำเข้า `.xlsx` หรือ `.xlsm` และส่งออกสมุดงานที่อัปเดตโดยเก็บ VBA ของไฟล์ `.xlsm` ที่รองรับ การส่งออกแผนที่สร้างใหม่และรายงาน S-Curve ต้องใช้ไฟล์แม่แบบตามหัวข้อ Excel export ด้านล่าง
- **PDF and PNG** · ส่งออกภาพ Gantt หรือเปิด PDF Preview เพื่อเลือกขนาดกระดาษ A3/A4 ช่วงวันที่ เฟส ตัวกรอง และคอลัมน์ก่อนดาวน์โหลด
- **Read-only reports** · ดาวน์โหลดรายงาน HTML ของแผนปัจจุบันหรือ Revision ที่เลือก หรือสร้างลิงก์อ่านอย่างเดียวเมื่อเชื่อม backend ของ Grantt
- **AI drafts via MCP** · ให้ AI ส่งร่าง WBS, ระยะเวลา และ Predecessor เข้า Grantt เปิดตรวจวันที่และสมมติฐานก่อนกด **Apply to Grantt** ร่างจะเปิดเป็นแผนแยกจากแผนหลัก

## Run locally / เปิดในเครื่อง

Install Node.js with npm and Python 3. จากนั้นรันคำสั่งนี้ในโฟลเดอร์โปรเจกต์

```sh
npm ci
npm run build
python -m http.server 8080 --directory public
```

Open [http://localhost:8080](http://localhost:8080). The app opens with an example schedule. Use **More → New from template** to start from a built-in schedule template.

การแก้แผนจะบันทึกในเบราว์เซอร์บนเครื่องที่ใช้งาน หากต้องการแก้แผนต่อจากไฟล์ Excel ที่นำเข้า ให้ส่งออกสมุดงานอัปเดตเก็บไว้

โหมด static ใช้จัดแผน ส่งออกไฟล์ และดาวน์โหลดรายงาน HTML ได้ ส่วน Team Sync, ลิงก์รายงาน และ MCP ใช้ Vercel Functions และ Private Blob

## Vercel deployment

Import this GitHub repository into Vercel with `main` as the production branch. Vercel uses `vercel.json` to run the build and deploy automatically after pushes. Connect a **private** Vercel Blob store, then configure `GRANTT_ACCESS_KEY` for the shared workspace and a separate `GRANTT_MCP_TOKEN` for AI clients.

- For Team Sync, hosted reports and AI draft review, use **Grantt Access** with username `grantt` and the workspace access key.
- MCP clients that support an authorization header can use the deployed `/mcp` endpoint with `Authorization: Bearer <token>`.
- Use `grantt_planning_rules` to read the scheduling rules, `grantt_preview_plan` to validate an unsaved plan, and `grantt_create_draft` to save it and return a review link.
- Use `grantt_analyze_draft` to inspect Critical Path, float, milestones, or Lookahead. Use `grantt_compare_drafts` to compare two saved drafts by WBS. Both accept draft IDs or review links. Keep WBS stable across drafts for the most useful comparison.

### Excel export / ส่งออก Excel

You can import an existing workbook and export the updated workbook. New schedules and S-Curve Excel reports use the included blank template assets in `dist/`.

แผนที่เริ่มในแอปต้องมีไฟล์แม่แบบ Excel และรายงาน S-Curve แบบ Excel ต้องมีไฟล์แม่แบบรายงานตามตำแหน่งด้านบน ส่วนการส่งออก PDF และ PNG ใช้จากหน้าแอปได้

## Source layout / โครงสร้างซอร์ส

| Path | Role |
| --- | --- |
| `dist/` | App entry point, styles, and scheduling modules |
| `src/` | React controls and chart export |
| `api/`, `server/`, `worker/` | Vercel API entry point, storage and access, and the Team Sync, reports, and MCP handlers |
| `scripts/` | Build the UI bundle and Vercel output |
