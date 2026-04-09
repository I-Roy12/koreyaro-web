import AppKit
import Foundation

let fm = FileManager.default
let inputDir = URL(fileURLWithPath: "docs/legal/screenshots")
let outputImage = URL(fileURLWithPath: "docs/legal/gva-screenshot-sheet.jpg")
let outputPdf = URL(fileURLWithPath: "docs/legal/gva-screenshot-sheet.pdf")

let imageFiles = (try? fm.contentsOfDirectory(at: inputDir, includingPropertiesForKeys: nil))?
  .filter { ["jpg", "jpeg", "png"].contains($0.pathExtension.lowercased()) }
  .sorted { $0.lastPathComponent < $1.lastPathComponent } ?? []

let labels: [String: String] = [
  "IMG_4578": "ホーム画面",
  "IMG_4579": "募集作成画面",
  "IMG_4580": "募集詳細・応募画面",
  "IMG_4582": "相談開始画面",
  "IMG_4584": "支払い準備画面",
  "IMG_4586": "利用規約（前半）",
  "IMG_4587": "利用規約（後半）",
  "IMG_4588": "プライバシーポリシー（前半）",
  "IMG_4589": "プライバシーポリシー（後半）"
]

guard !imageFiles.isEmpty else {
  fputs("No images found in \(inputDir.path)\n", stderr)
  exit(1)
}

let columns = 3
let rows = Int(ceil(Double(imageFiles.count) / Double(columns)))
let tileWidth = 320
let tileHeight = 610
let innerImageHeight = 560
let padding = 28
let gutter = 22
let titleHeight = 70
let canvasWidth = padding * 2 + columns * tileWidth + (columns - 1) * gutter
let canvasHeight = padding * 2 + titleHeight + rows * tileHeight + (rows - 1) * gutter

func drawSheet(in context: NSGraphicsContext) {
  NSGraphicsContext.current = context

  NSColor(calibratedWhite: 0.97, alpha: 1.0).setFill()
  NSBezierPath(rect: NSRect(x: 0, y: 0, width: canvasWidth, height: canvasHeight)).fill()

  let title = "コレやろ！ 画面キャプチャ一覧"
  let subtitle = "弁護士相談用 / 9 screens / \(DateFormatter.localizedString(from: Date(), dateStyle: .medium, timeStyle: .none))"
  let titleStyle = NSMutableParagraphStyle()
  titleStyle.alignment = .left
  let subtitleStyle = NSMutableParagraphStyle()
  subtitleStyle.alignment = .left

  let titleRect = NSRect(x: padding, y: canvasHeight - padding - 36, width: canvasWidth - padding * 2, height: 36)
  (title as NSString).draw(
    in: titleRect,
    withAttributes: [
      .font: NSFont.boldSystemFont(ofSize: 28),
      .foregroundColor: NSColor.black,
      .paragraphStyle: titleStyle
    ]
  )

  let subtitleRect = NSRect(x: padding, y: canvasHeight - padding - 60, width: canvasWidth - padding * 2, height: 20)
  (subtitle as NSString).draw(
    in: subtitleRect,
    withAttributes: [
      .font: NSFont.systemFont(ofSize: 13),
      .foregroundColor: NSColor.darkGray,
      .paragraphStyle: subtitleStyle
    ]
  )

  for (index, fileURL) in imageFiles.enumerated() {
    let col = index % columns
    let row = index / columns
    let x = padding + col * (tileWidth + gutter)
    let y = canvasHeight - padding - titleHeight - tileHeight - row * (tileHeight + gutter)
    let tileRect = NSRect(x: x, y: y, width: tileWidth, height: tileHeight)

    let shadow = NSShadow()
    shadow.shadowBlurRadius = 10
    shadow.shadowOffset = NSSize(width: 0, height: -2)
    shadow.shadowColor = NSColor(calibratedWhite: 0.0, alpha: 0.10)
    shadow.set()

    let tilePath = NSBezierPath(roundedRect: tileRect, xRadius: 18, yRadius: 18)
    NSColor.white.setFill()
    tilePath.fill()

    NSGraphicsContext.current?.saveGraphicsState()
    let clipPath = NSBezierPath(roundedRect: NSRect(x: x + 12, y: y + 38, width: tileWidth - 24, height: innerImageHeight), xRadius: 12, yRadius: 12)
    clipPath.addClip()

    if let image = NSImage(contentsOf: fileURL) {
      let imageSize = image.size
      let availableWidth = CGFloat(tileWidth - 24)
      let availableHeight = CGFloat(innerImageHeight)
      let scale = max(availableWidth / imageSize.width, availableHeight / imageSize.height)
      let drawWidth = imageSize.width * scale
      let drawHeight = imageSize.height * scale
      let drawX = CGFloat(x + 12) + (availableWidth - drawWidth) / 2
      let drawY = CGFloat(y + 38) + (availableHeight - drawHeight) / 2
      image.draw(
        in: NSRect(x: drawX, y: drawY, width: drawWidth, height: drawHeight),
        from: .zero,
        operation: .copy,
        fraction: 1.0
      )
    }

    NSGraphicsContext.current?.restoreGraphicsState()

    let badgeRect = NSRect(x: x + 14, y: y + tileHeight - 34, width: 34, height: 22)
    let badgePath = NSBezierPath(roundedRect: badgeRect, xRadius: 11, yRadius: 11)
    NSColor(calibratedRed: 0.12, green: 0.15, blue: 0.23, alpha: 0.92).setFill()
    badgePath.fill()
    ("\(index + 1)" as NSString).draw(
      in: NSRect(x: badgeRect.origin.x, y: badgeRect.origin.y + 2, width: badgeRect.width, height: badgeRect.height),
      withAttributes: [
        .font: NSFont.boldSystemFont(ofSize: 12),
        .foregroundColor: NSColor.white,
        .paragraphStyle: {
          let p = NSMutableParagraphStyle()
          p.alignment = .center
          return p
        }()
      ]
    )

    let baseName = fileURL.deletingPathExtension().lastPathComponent
    let label = labels[baseName] ?? baseName
    (label as NSString).draw(
      in: NSRect(x: x + 14, y: y + 14, width: tileWidth - 28, height: 18),
      withAttributes: [
        .font: NSFont.boldSystemFont(ofSize: 12),
        .foregroundColor: NSColor.black
      ]
    )

    (baseName as NSString).draw(
      in: NSRect(x: x + 14, y: y + 3, width: tileWidth - 28, height: 12),
      withAttributes: [
        .font: NSFont.systemFont(ofSize: 10),
        .foregroundColor: NSColor.darkGray
      ]
    )
  }
}

let bitmap = NSBitmapImageRep(
  bitmapDataPlanes: nil,
  pixelsWide: canvasWidth,
  pixelsHigh: canvasHeight,
  bitsPerSample: 8,
  samplesPerPixel: 4,
  hasAlpha: true,
  isPlanar: false,
  colorSpaceName: .deviceRGB,
  bytesPerRow: 0,
  bitsPerPixel: 0
)!
bitmap.size = NSSize(width: canvasWidth, height: canvasHeight)
let bitmapContext = NSGraphicsContext(bitmapImageRep: bitmap)!
drawSheet(in: bitmapContext)

if let jpgData = bitmap.representation(using: .jpeg, properties: [.compressionFactor: 0.92]) {
  try jpgData.write(to: outputImage)
}

let pdfData = NSMutableData()
var mediaBox = CGRect(x: 0, y: 0, width: canvasWidth, height: canvasHeight)
guard let consumer = CGDataConsumer(data: pdfData as CFMutableData),
      let pdfContext = CGContext(consumer: consumer, mediaBox: &mediaBox, nil) else {
  fputs("Failed to create PDF context\n", stderr)
  exit(1)
}
pdfContext.beginPDFPage(nil)
let nsContext = NSGraphicsContext(cgContext: pdfContext, flipped: false)
drawSheet(in: nsContext)
pdfContext.endPDFPage()
pdfContext.closePDF()
try pdfData.write(to: outputPdf)

print(outputImage.path)
print(outputPdf.path)
