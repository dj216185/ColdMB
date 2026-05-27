import sys
from fpdf import FPDF

class PDF(FPDF):
    def header(self):
        self.set_font('Arial', 'B', 16)
        self.cell(0, 10, 'Alex Mercer', 0, 1, 'C')
        self.set_font('Arial', 'I', 10)
        self.cell(0, 10, 'Email: alex.mercer@example.com | Phone: +1-555-0199 | GitHub: github.com/alexmercer', 0, 1, 'C')
        self.ln(5)

    def section_title(self, title):
        self.set_font('Arial', 'B', 12)
        self.cell(0, 10, title, 0, 1, 'L')
        self.line(10, self.get_y(), 200, self.get_y())
        self.ln(2)

    def section_content(self, text, is_bold=False):
        self.set_font('Arial', 'B' if is_bold else '', 10)
        self.multi_cell(0, 5, text)
        self.ln(2)

def generate_resume(filename="resume.pdf"):
    pdf = PDF()
    pdf.add_page()
    
    # Professional Summary
    pdf.section_title('Professional Summary')
    pdf.section_content(
        'Passionate Software Engineer with 6+ years of experience designing and implementing highly scalable web applications. '
        'Proven track record of leveraging cloud environments and modern JavaScript frameworks to deliver robust technical solutions.'
    )
    
    # Skills
    pdf.section_title('Top Skills')
    pdf.section_content('JavaScript, Node.js, React, Google Cloud Platform, Python')
    
    # Work Experience
    pdf.section_title('Work Experience')
    
    pdf.section_content('Senior Software Engineer - TechCorp (2022 - Present)', is_bold=True)
    pdf.section_content(
        '- Designed and built microservices architecture handling 1M+ daily active requests.\n'
        '- Spearheaded migration of legacy services to Google Cloud Platform, reducing infrastructure costs by 20%.\n'
        '- Led a team of 4 software engineers in delivering premium UI components using React.'
    )
    
    pdf.section_content('Full Stack Developer - WebFlow Solutions (2020 - 2022)', is_bold=True)
    pdf.section_content(
        '- Developed and maintained Express/Node.js backend APIs.\n'
        '- Optimized SQL queries and database schemas, resulting in 40% faster page loads.\n'
        '- Implemented state-of-the-art authentication mechanisms using OAuth2.'
    )
    
    pdf.section_content('Frontend Engineer - CodeStart (2018 - 2020)', is_bold=True)
    pdf.section_content(
        '- Created responsive web designs using vanilla HTML, CSS, and modern JavaScript.\n'
        '- Integrated REST APIs and worked closely with design and product teams.'
    )
    
    pdf.output(filename)
    print(f"Mock resume successfully generated at {filename}")

if __name__ == "__main__":
    generate_resume()
