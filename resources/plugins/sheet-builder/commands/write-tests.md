---
description: Write tests that feed sheet-json in and assert sheet-json out for the code under test
argument-hint: <function, file or feature to test>
---

Write tests for: $ARGUMENTS

Use the `sheet-json-test-author` skill. Get fixtures from `sheet-json-synthesize`. Build expected workbooks by hand from the requirements with `workbook_create`, `workbook_add_rows` and `workbook_add_items`, never from the code's own output. Run the new tests with the project's runner and show that one of them fails when the code is wrong.
