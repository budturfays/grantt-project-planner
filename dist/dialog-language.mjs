// Translate controls, never task names, table data, free text or persisted option values.
const pairs=`Project title|ชื่อโครงการ
Project start|วันเริ่มโครงการ
Working week|สัปดาห์ทำงาน
Every day|ทุกวัน
On-device AI|AI บนอุปกรณ์
Quick draft|ร่างแผนด่วน
Use ChatGPT|ใช้ ChatGPT
Copy prompt|คัดลอกคำสั่ง
Review JSON|ตรวจสอบ JSON
Save & open|บันทึกและเปิด
Days|วัน
Assignee|ผู้รับผิดชอบงาน
No linked tasks|ไม่มีงานที่เชื่อมโยง
Auto|อัตโนมัติ
Manual|กำหนดเอง
Non-working Days|วันหยุดประจำสัปดาห์
Holidays|วันหยุดพิเศษ
Entry|รายการ
Project overhead|ค่าใช้จ่ายส่วนกลาง
Category|หมวดหมู่
Amount (THB)|จำนวนเงิน (บาท)
Budget date|วันที่ตั้งงบ
Payment due|กำหนดชำระ
Paid on|ชำระเมื่อ
Reference / note|เลขอ้างอิง / หมายเหตุ
Save entry|บันทึกรายการ
Monthly CSV|CSV รายเดือน
Entries CSV|CSV รายการ
Received|รับแล้ว
Paid|จ่ายแล้ว
Edit|แก้ไข
No manual entries yet.|ยังไม่มีรายการที่กรอกเอง
Schedule version|รุ่นของแผน
Create read-only link|สร้างลิงก์สำหรับดู
Download HTML|ดาวน์โหลด HTML
Read-only link|ลิงก์สำหรับดู
Copy link|คัดลอกลิงก์
Order|สั่งซื้อ
Delivery|ส่งของ
Client|ลูกค้า
Revision|ฉบับแก้ไข
Schedule status|สถานะแผนงาน
Attention required|เรื่องที่ต้องติดตาม
Delivery & approval risks|ความเสี่ยงด้านการส่งมอบและอนุมัติ
All|ทั้งหมด
Daily demand & overload|ความต้องการรายวันและภาระงานส่วนเกิน
Assigned work|งานที่มอบหมาย
Paper|กระดาษ
Orientation|แนวกระดาษ
Scale (%)|ขนาดพิมพ์ (%)
Title block|หัวกระดาษ
Prepared by|ผู้จัดทำ
Checked by|ผู้ตรวจสอบ
Approved by|ผู้อนุมัติ
To|ถึง
Export timesheet CSV|ส่งออกเวลาทำงาน CSV
Weekly workload|ภาระงานรายสัปดาห์
Task estimate|ประมาณชั่วโมงทำงาน
Save estimate|บันทึกประมาณการ
Capacity|กำลังทำงาน
Hours per workday|ชั่วโมงต่อวันทำงาน
Save capacity|บันทึกกำลังทำงาน
Time log|บันทึกเวลา
Work date|วันที่ทำงาน
Rate (THB/h)|อัตรา (บาท/ชม.)
Log time|เพิ่มบันทึกเวลา
Allocated h|ชั่วโมงที่จัดสรร
Capacity h|ชั่วโมงที่รองรับ
Preview|ดูตัวอย่าง
Excess hours|ชั่วโมงส่วนเกิน
Proposed|ข้อเสนอ
Remaining overload|ภาระงานส่วนเกินที่เหลือ
Check for updates|ตรวจสอบการอัปเดต
Install app|ติดตั้งแอป
Save copy|บันทึกสำเนา
Download backup|ดาวน์โหลดข้อมูลสำรอง
Restore file|กู้คืนจากไฟล์
Open|เปิด
No saved copies yet.|ยังไม่มีสำเนา
Review by task|ตรวจสอบรายงานตามงาน
Gap|ผลต่าง
Project impact|ผลกระทบต่อโครงการ
Level resources|จัดสมดุลกำลังคน
Budget rate (THB/h)|อัตรางบ (บาท/ชม.)
Review CSV|ส่งออกผลตรวจ CSV
No matching tasks.|ไม่พบงานที่ตรงเงื่อนไข
Project calendar|ปฏิทินโครงการ
Choose a trusted XML file (up to 12 MB)|เลือกไฟล์ XML ที่เชื่อถือได้ (ไม่เกิน 12 MB)
Refresh|รีเฟรช
Review note|หมายเหตุการตรวจ
Request changes|ขอแก้ไข
Save Revision|บันทึกฉบับแก้ไข
Revision Name|ชื่อฉบับแก้ไข
Revision Note|เหตุผลที่แก้ไข
Compare To|เทียบกับ
Difference|ความแตกต่าง
Stage change|เพิ่มการเปลี่ยนแปลงจำลอง
Discard all|ยกเลิกทั้งหมด
Apply selected|ใช้รายการที่เลือก
Remove|ลบรายการ
Calendar days|วันตามปฏิทิน
Apply changes|ใช้การเปลี่ยนแปลง
Project finish|วันจบโครงการ
Field|ช่องข้อมูล
Progress (%)|ความก้าวหน้า (%)
Assignees (comma separated)|ผู้รับงาน (คั่นด้วยจุลภาค)
Estimated hours|ชั่วโมงที่ประมาณไว้
New value|ค่าใหม่
Apply to selection|ใช้กับรายการที่เลือก
Select task|เลือกงาน
Result|ผลตรวจ
Remove photo|ลบรูป
Overdue tasks|งานเกินกำหนด
Inspections to close|งานตรวจที่ต้องปิด
Report date|วันที่รายงาน
Inspection date|วันที่ตรวจ
Due date|วันครบกำหนด
Workers|จำนวนคนงาน
Work performed|งานที่ดำเนินการ
Issues / next action|ปัญหา / งานที่ต้องทำต่อ
Photo · compressed and included in shared plans|รูปถ่ายจะถูกย่อและแนบไปกับแผนที่แชร์
Request no. / scope|เลขใบขอตรวจ / ขอบเขตงาน
Inspector|ผู้ตรวจ
Responsible|ผู้รับผิดชอบ
QC checklist · one check per line|รายการตรวจ QC หนึ่งข้อต่อบรรทัด
Milestone / invoice|งวดงาน / ใบแจ้งหนี้
Received (THB)|รับเงินแล้ว (บาท)
Actual activity|งานที่เริ่มหรือเสร็จจริง
Overdue work|งานที่เกินกำหนด
Name|ชื่อ
Non-working days|วันที่ไม่ทำงาน
Use calendar|ใช้ปฏิทิน
Cancel edit|ยกเลิกการแก้ไข
Start no earlier than|เริ่มได้เร็วที่สุด
Finish no later than|เสร็จภายใน
Copy calendar to tasks assigned to|คัดลอกปฏิทินไปยังงานของ
Selected task only|เฉพาะงานที่เลือก
Comments|ความคิดเห็น
Add comment|เพิ่มความคิดเห็น
Team Sync|ซิงก์ทีม
Share this schedule|แชร์แผนงานนี้
Create shared plan|สร้างแผนที่แชร์
Join an existing plan|เข้าร่วมแผนที่มีอยู่
Join room|เข้าร่วมห้อง
Link access|สิทธิ์ของลิงก์
Room link|ลิงก์ห้อง
Replace link|เปลี่ยนลิงก์
Private owner link|ลิงก์ส่วนตัวของเจ้าของ
Leave room|ออกจากห้อง
Conflicting edits|การแก้ไขขัดแย้งกัน
Save mine as separate room|บันทึกของฉันเป็นห้องใหม่
Use team version|ใช้ฉบับของทีม
Sign in|เข้าสู่ระบบ
Submit for review|ส่งตรวจ
Template|แม่แบบ
Reset estimates|คืนค่าประมาณการ
Create schedule|สร้างแผนงาน
Dependency chain|ลำดับงานที่เชื่อมโยง
Resource Leveling|จัดสมดุลทรัพยากร
Install & offline|ติดตั้งและใช้ออฟไลน์
Progress variance|ผลต่างความก้าวหน้า
Import Project XML|นำเข้า Project XML
Export Project XML|ส่งออก Project XML
Schedule review|ตรวจทานแผน
What-if schedule|จำลองแผนงาน
Move selected tasks|เลื่อนงานที่เลือก
New from template|สร้างจากแม่แบบ
Select rows|เลือกแถว
Select visible tasks|เลือกงานที่แสดง
Clear selection|ยกเลิกการเลือก
Task details|รายละเอียดของงาน
Add task below|เพิ่มงานด้านล่าง
Add subtask|เพิ่มงานย่อย
Bulk edit|แก้ไขหลายรายการ
Copy rows|คัดลอกแถว
Move dates…|เลื่อนวันที่…
Stop selecting|หยุดเลือก
Drawing no. / title|เลขที่แบบ / ชื่อแบบ
Approval due|กำหนดอนุมัติ
Submitted on|วันที่ส่ง
Draft|ฉบับร่าง
Submitted|ส่งแล้ว
Revise|แก้ไขแบบ
Approved|อนุมัติแล้ว
To order|รอสั่งซื้อ
Ordered|สั่งแล้ว
In transit|อยู่ระหว่างขนส่ง
Requested|ขอตรวจแล้ว
Reinspect|ตรวจซ้ำ
Passed|ผ่าน
Data quality|คุณภาพข้อมูล
Checks passed|ผ่านการตรวจ
Checks failed|ไม่ผ่านการตรวจ
Tasks to review|งานที่ต้องตรวจ
Amount|จำนวนเงิน
Balance|คงเหลือ
Outstanding|ยอดค้างรับ
Material / PO|วัสดุ / ใบสั่งซื้อ
Lead (d)|ระยะจัดหา (วัน)
Buffer (d)|เวลาสำรอง (วัน)
Work|งานที่ทำ
Photo|รูปถ่าย
QC checks|รายการตรวจ QC
Total THB|รวม (บาท)
Checks|การตรวจ
Project finish date|วันสิ้นสุดโครงการ`;
export const dialogLabels=Object.fromEntries(pairs.split('\n').map(line=>line.split('|')));
export const controlSelectors=[
  '#sheet-tools button','dialog .dialog-head button','dialog button.button','dialog label:not([data-checks] label,.field-progress)',
  'dialog legend','dialog thead th','dialog .planning-footer button','dialog .planning-form button',
  '#field-center .supply-line option','#site-entry [name=state] option','#field-center .field-table+ h3',
  '#field-center section>h3','#field-center section>p:not(.field-note)','#task-fields summary',
  '#sheet-bulk option[value]','#scenario-dialog select[name=mode] option','#plan-library .dialog-body>p',
  '#project-controls h3','#labor-dialog h3','#team-dialog h3','#cash-flow h3','#task-calendars h3'
].join(',');
