import JSZip from 'jszip'

interface SettlementDocument {
  title: string
  supplier: string
  customer: string
  issueDate: string
  periodTitle: string
  period: string
  headers: [string, string, string]
  values: [string, string, string]
  exactUsage: string
  confirmation: string
  customerSignature: string
  signatureDate: string
}

function escapeXml(value: string): string {
  return value
    .replaceAll(/[^\t\n\r\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu, '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;')
}

function paragraph(
  text: string,
  options: {
    bold?: boolean
    center?: boolean
    after?: number
    size?: number
  } = {}
): string {
  return `<w:p><w:pPr><w:spacing w:after="${options.after ?? 260}" w:line="300" w:lineRule="auto"/>${options.center ? '<w:jc w:val="center"/>' : ''}</w:pPr><w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:eastAsia="宋体"/>${options.bold ? '<w:b/>' : ''}<w:sz w:val="${options.size ?? 22}"/></w:rPr><w:t xml:space="preserve">${escapeXml(text)}</w:t></w:r></w:p>`
}

function tableCell(text: string, width: number, header = false): string {
  return `<w:tc><w:tcPr><w:tcW w:w="${width}" w:type="dxa"/><w:vAlign w:val="center"/>${header ? '<w:shd w:fill="EDF0F3"/>' : ''}</w:tcPr>${paragraph(text, { bold: header, center: true, after: 0 })}</w:tc>`
}

/** Build a native, editable Word document using the existing ZIP dependency. */
export async function createSettlementDocx(
  data: SettlementDocument
): Promise<Blob> {
  const zip = new JSZip()
  const widths = [3300, 2600, 2600]
  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>
${paragraph(data.title, { bold: true, center: true, size: 36, after: 500 })}
${paragraph(data.supplier)}
${paragraph(data.customer)}
${paragraph(data.issueDate, { after: 420 })}
${paragraph(data.periodTitle, { bold: true, after: 180 })}
${paragraph(data.period, { after: 360 })}
<w:tbl><w:tblPr><w:tblW w:w="8500" w:type="dxa"/><w:jc w:val="center"/><w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map((side) => `<w:${side} w:val="single" w:sz="6" w:color="555555"/>`).join('')}</w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar><w:top w:w="150" w:type="dxa"/><w:left w:w="120" w:type="dxa"/><w:bottom w:w="150" w:type="dxa"/><w:right w:w="120" w:type="dxa"/></w:tblCellMar></w:tblPr>
<w:tblGrid>${widths.map((width) => `<w:gridCol w:w="${width}"/>`).join('')}</w:tblGrid>
<w:tr><w:trPr><w:tblHeader/><w:cantSplit/></w:trPr>${data.headers.map((text, index) => tableCell(text, widths[index], true)).join('')}</w:tr>
<w:tr><w:trPr><w:cantSplit/></w:trPr>${data.values.map((text, index) => tableCell(text, widths[index])).join('')}</w:tr></w:tbl>
${paragraph(data.exactUsage, { size: 20, after: 300 })}
${paragraph(data.confirmation, { after: 700 })}
<w:tbl><w:tblPr><w:tblW w:w="8500" w:type="dxa"/><w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid><w:gridCol w:w="4250"/><w:gridCol w:w="4250"/></w:tblGrid>
<w:tr><w:trPr><w:cantSplit/></w:trPr>
<w:tc><w:tcPr><w:tcW w:w="4250" w:type="dxa"/></w:tcPr><w:p/></w:tc>
<w:tc><w:tcPr><w:tcW w:w="4250" w:type="dxa"/></w:tcPr>${paragraph(data.customerSignature)}${paragraph('________________')}${paragraph(data.signatureDate)}</w:tc>
</w:tr></w:tbl><w:p/>
<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720"/></w:sectPr>
</w:body></w:document>`

  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`
  )
  zip.file(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`
  )
  zip.file('word/document.xml', documentXml)
  return zip.generateAsync({
    type: 'blob',
    compression: 'DEFLATE',
    mimeType:
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  })
}
