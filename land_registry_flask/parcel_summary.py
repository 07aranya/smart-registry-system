from io import BytesIO
from xml.sax.saxutils import escape

from reportlab.graphics.barcode.qr import QrCodeWidget
from reportlab.graphics.shapes import Drawing
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer


def parcel_pdf(parcel, verification_url):
    output = BytesIO()
    styles = getSampleStyleSheet()
    story = [Paragraph("SYNTHETIC DATA | LAND REGISTRY DEMO", styles["Heading3"]),
             Paragraph("Parcel summary", styles["Title"]), Spacer(1, 16)]
    fields = [
        ("Parcel number", parcel["property_number"]), ("Owner", parcel["current_owner"]),
        ("Property type", parcel["property_type"]), ("Area (sq.ft)", parcel["area"]),
        ("Location", parcel["location"]), ("Village", parcel["village"]),
        ("City", parcel["city"]), ("Status", parcel["property_status"]),
        ("Registered", parcel["registration_date"]),
    ]
    for label, value in fields:
        story.append(Paragraph(f"<b>{label}</b> &nbsp; {escape(str(value or '—'))}", styles["BodyText"]))
    qr = QrCodeWidget(verification_url, barWidth=120, barHeight=120,
                      barFillColor=colors.HexColor("#12352D"))
    drawing = Drawing(120, 120)
    drawing.add(qr)
    story.extend([Spacer(1, 18), drawing, Paragraph("Scan to open the parcel record.", styles["BodyText"])])
    SimpleDocTemplate(output, pagesize=A4, title="Synthetic parcel summary").build(story)
    output.seek(0)
    return output
