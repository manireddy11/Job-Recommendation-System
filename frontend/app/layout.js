import "./globals.css";

export const metadata = {
  title: "Job Matcher — Smart Resume-to-Job Recommendations",
  description:
    "Upload your resume to discover tailored job matches with clear skill alignment and qualification checks.",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}