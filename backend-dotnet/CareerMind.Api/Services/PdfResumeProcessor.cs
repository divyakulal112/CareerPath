using System.Text;
using System.Text.RegularExpressions;
using CareerMind.Api.DTOs;
using CareerMind.Api.Interfaces;
using CareerMind.Api.Middleware;
using PDFtoImage;
using QuestPDF.Fluent;
using QuestPDF.Helpers;
using QuestPDF.Infrastructure;
using UglyToad.PdfPig;
using UglyToad.PdfPig.Exceptions;

namespace CareerMind.Api.Services;

/// <summary>
/// Pure .NET PDF resume text extractor (PdfPig), deterministic section/skill/quality
/// analyzer, career role matcher, and ATS-friendly PDF exporter (QuestPDF).
/// </summary>
public sealed partial class PdfResumeProcessor : IPdfResumeProcessor
{
    public const int MaxPdfBytes = 5 * 1024 * 1024; // 5 MB
    public const int MaxResumePages = 10;

    private static readonly byte[] PdfMagicSignature = "%PDF-"u8.ToArray();

    private static readonly string[] KnownSkills =
    [
        "Python", "JavaScript", "TypeScript", "Java", "C++", "C#", "Go", "Rust",
        "SQL", "PostgreSQL", "MySQL", "MongoDB", "Supabase", "Firebase",
        "React", "Next.js", "Vue", "Angular", "HTML", "CSS", "Tailwind CSS",
        "Node.js", "Express", "FastAPI", "Django", "Flask", "REST API", "GraphQL",
        "Docker", "Kubernetes", "Git", "GitHub", "Linux", "AWS", "Azure", "GCP", "CI/CD",
        "Machine Learning", "Deep Learning", "PyTorch", "TensorFlow", "scikit-learn",
        "Pandas", "NumPy", "Power BI", "Tableau", "Excel", "Data Analysis", "Statistics",
        "Figma", "UI/UX", "Wireframing", "Prototyping", "Testing", "Jest", "Pytest",
        "Agile", "Communication", "Leadership", "Problem Solving"
    ];

    private static readonly Dictionary<string, string[]> RoleSkillRubrics = new(StringComparer.OrdinalIgnoreCase)
    {
        ["Frontend Developer"] = ["HTML", "CSS", "JavaScript", "TypeScript", "React", "Git", "REST API", "Testing"],
        ["Backend Developer"] = ["Python", "FastAPI", "SQL", "PostgreSQL", "REST API", "Git", "Docker", "Testing"],
        ["Full Stack Developer"] = ["HTML", "CSS", "JavaScript", "React", "Python", "Node.js", "SQL", "REST API", "Git", "Docker"],
        ["Python Developer"] = ["Python", "FastAPI", "Django", "SQL", "PostgreSQL", "REST API", "Git", "Pytest"],
        ["Data Analyst"] = ["Python", "SQL", "Excel", "Pandas", "Data Analysis", "Statistics", "Power BI", "Tableau"],
        ["Machine Learning Engineer"] = ["Python", "Machine Learning", "Deep Learning", "PyTorch", "scikit-learn", "Pandas", "NumPy", "SQL", "Docker", "Git"],
        ["DevOps Engineer"] = ["Linux", "Docker", "Kubernetes", "CI/CD", "AWS", "Git", "Python"],
        ["UI/UX Designer"] = ["Figma", "UI/UX", "Wireframing", "Prototyping", "HTML", "CSS", "Communication"]
    };

    private static readonly (string Name, Regex Pattern)[] SectionHeadingPatterns =
    [
        ("education", new Regex(@"^(education|academic\s+background|qualifications)\b", RegexOptions.IgnoreCase | RegexOptions.Compiled)),
        ("skills", new Regex(@"^(skills|technical\s+skills|core\s+competencies|technologies)\b", RegexOptions.IgnoreCase | RegexOptions.Compiled)),
        ("projects", new Regex(@"^(projects|academic\s+projects|personal\s+projects|key\s+projects)\b", RegexOptions.IgnoreCase | RegexOptions.Compiled)),
        ("experience", new Regex(@"^(experience|work\s+experience|internships?|employment|professional\s+experience)\b", RegexOptions.IgnoreCase | RegexOptions.Compiled)),
        ("certifications", new Regex(@"^(certifications?|licenses?|courses|awards)\b", RegexOptions.IgnoreCase | RegexOptions.Compiled)),
        ("summary", new Regex(@"^(summary|profile|objective|about\s+me)\b", RegexOptions.IgnoreCase | RegexOptions.Compiled))
    ];

    private static readonly HashSet<string> LanguageSkills = new(StringComparer.OrdinalIgnoreCase)
    {
        "python", "javascript", "typescript", "java", "c", "c++", "c#", "go", "golang",
        "rust", "kotlin", "swift", "php", "ruby", "sql", "r", "scala", "html", "css",
        "html5", "css3", "bash", "shell", "dart"
    };

    private static readonly HashSet<string> FrameworkSkills = new(StringComparer.OrdinalIgnoreCase)
    {
        "react", "next.js", "nextjs", "vue", "angular", "svelte", "node.js", "nodejs",
        "express", "fastapi", "django", "flask", "spring", "spring boot", "tailwindcss",
        "tailwind", "bootstrap", "redux", "graphql", "rest", "rest api", "rest apis",
        "pandas", "numpy", "scikit-learn", "tensorflow", "pytorch", "flutter"
    };

    private static readonly HashSet<string> DataCloudSkills = new(StringComparer.OrdinalIgnoreCase)
    {
        "postgresql", "postgres", "mysql", "mongodb", "sqlite", "redis", "supabase",
        "firebase", "aws", "azure", "gcp", "google cloud", "docker", "kubernetes",
        "ci/cd", "github actions", "linux", "nginx", "git", "github", "postman",
        "jira", "figma", "power bi", "tableau", "excel", "vite", "webpack"
    };

    private static int _questPdfLicenseInitialized;

    [GeneratedRegex(@"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")]
    private static partial Regex EmailRegex();

    [GeneratedRegex(@"(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{3}\)?[\s.-]?)?\d{3}[\s.-]?\d{4}")]
    private static partial Regex PhoneRegex();

    [GeneratedRegex(@"(?:https?://)?(?:www\.)?linkedin\.com/in/[A-Za-z0-9_-]+/?", RegexOptions.IgnoreCase)]
    private static partial Regex LinkedinRegex();

    [GeneratedRegex(@"(?:https?://)?(?:www\.)?github\.com/[A-Za-z0-9_-]+/?", RegexOptions.IgnoreCase)]
    private static partial Regex GithubRegex();

    [GeneratedRegex(@"\b\w+\b")]
    private static partial Regex WordRegex();

    [GeneratedRegex(@"\b\d+\s*(%|x|\+|users|projects|hours|ms|s|k|m)\b", RegexOptions.IgnoreCase)]
    private static partial Regex MetricsRegex();

    [GeneratedRegex(@"^(?:page\s*)?\d+\s*(?:of|/)\s*\d+$", RegexOptions.IgnoreCase)]
    private static partial Regex PageFooterRegex();

    [GeneratedRegex(@"[^A-Za-z0-9._-]+")]
    private static partial Regex UnsafeFileNameRegex();

    public (string RawText, int PageCount) ExtractTextFromPdf(byte[] fileBytes)
    {
        if (fileBytes is null || fileBytes.Length < PdfMagicSignature.Length || !fileBytes.AsSpan(0, PdfMagicSignature.Length).SequenceEqual(PdfMagicSignature))
        {
            throw new ArgumentException("Uploaded file is not a valid PDF document.");
        }

        if (fileBytes.Length > MaxPdfBytes)
        {
            throw new ArgumentException("PDF file exceeds the 5 MB size limit.");
        }

        PdfDocument document;
        try
        {
            document = PdfDocument.Open(fileBytes);
        }
        catch (PdfDocumentEncryptedException)
        {
            throw new ArgumentException("Encrypted or password-protected PDFs cannot be analyzed.");
        }
        catch (Exception)
        {
            throw new ArgumentException("Unable to open PDF file. Ensure it is not corrupted or encrypted.");
        }

        using (document)
        {
            if (document.IsEncrypted)
            {
                throw new ArgumentException("Encrypted or password-protected PDFs cannot be analyzed.");
            }

            var pageCount = document.NumberOfPages;
            var pagesToRead = Math.Min(pageCount, MaxResumePages);
            var sb = new StringBuilder();

            for (var i = 1; i <= pagesToRead; i++)
            {
                var page = document.GetPage(i);
                var pageText = ExtractLinesFromPage(page);
                if (!string.IsNullOrWhiteSpace(pageText))
                {
                    if (sb.Length > 0) sb.Append('\n');
                    sb.Append(pageText.Trim());
                }
            }

            return (sb.ToString().Trim(), pageCount);
        }
    }

    private static string ExtractLinesFromPage(UglyToad.PdfPig.Content.Page page)
    {
        var words = page.GetWords().ToList();
        if (words.Count == 0)
        {
            return page.Text ?? string.Empty;
        }

        // Group words by approximate baseline Y (top-to-bottom) and sort left-to-right
        var lines = new List<(double Y, List<UglyToad.PdfPig.Content.Word> Words)>();
        foreach (var word in words.OrderByDescending(w => w.BoundingBox.Bottom).ThenBy(w => w.BoundingBox.Left))
        {
            var y = word.BoundingBox.Bottom;
            var existing = lines.FirstOrDefault(l => Math.Abs(l.Y - y) <= 3.5);
            if (existing.Words is not null)
            {
                existing.Words.Add(word);
            }
            else
            {
                lines.Add((y, [word]));
            }
        }

        var sb = new StringBuilder();
        foreach (var (_, lineWords) in lines.OrderByDescending(l => l.Y))
        {
            var lineText = string.Join(' ', lineWords.OrderBy(w => w.BoundingBox.Left).Select(w => w.Text));
            if (!string.IsNullOrWhiteSpace(lineText))
            {
                sb.AppendLine(lineText);
            }
        }

        return sb.ToString();
    }

    public string PrepareResumeTextForLlm(string rawText, int maxChars = 6000)
    {
        if (string.IsNullOrWhiteSpace(rawText))
        {
            return string.Empty;
        }

        var cleanedLines = new List<string>();
        var blankRun = 0;
        foreach (var rawLine in rawText.Replace("\r\n", "\n").Replace('\r', '\n').Split('\n'))
        {
            var line = Regex.Replace(rawLine, @"[ \t]+", " ").Trim();
            if (line.Length == 0)
            {
                blankRun++;
                if (blankRun <= 1 && cleanedLines.Count > 0)
                {
                    cleanedLines.Add(string.Empty);
                }
                continue;
            }

            if (PageFooterRegex().IsMatch(line))
            {
                continue;
            }

            blankRun = 0;
            cleanedLines.Add(line);
        }

        var compacted = string.Join('\n', cleanedLines).Trim();
        if (compacted.Length <= maxChars)
        {
            return compacted;
        }

        var cutoff = compacted[..maxChars];
        var lastNl = cutoff.LastIndexOf('\n');
        if (lastNl > (int)(maxChars * 0.8))
        {
            return cutoff[..lastNl].Trim();
        }

        var lastSpace = cutoff.LastIndexOf(' ');
        return lastSpace > 0 ? cutoff[..lastSpace].Trim() : cutoff.Trim();
    }

    public ExtractedResumeDataDto ParseResumeText(string rawText, int pageCount)
    {
        var contact = ExtractContact(rawText);
        var sections = SplitSections(rawText);
        var skills = ExtractSkills(rawText, sections["skills"]);
        var wordCount = WordRegex().Matches(rawText).Count;

        return new ExtractedResumeDataDto(
            Contact: contact,
            Education: sections["education"].Take(12).ToList(),
            Skills: skills.Take(40).ToList(),
            Projects: sections["projects"].Take(15).ToList(),
            Experience: sections["experience"].Take(15).ToList(),
            Certifications: sections["certifications"].Take(10).ToList(),
            WordCount: wordCount,
            PageCount: pageCount,
            RawTextPreview: rawText.Length <= 800 ? rawText : rawText[..800]);
    }

    public (List<string> MissingSections, List<string> UnclearItems, List<string> Suggestions) EvaluateResumeQuality(
        ExtractedResumeDataDto extracted,
        string rawText)
    {
        var missing = new List<string>();
        var unclear = new List<string>();
        var suggestions = new List<string>();

        if (string.IsNullOrWhiteSpace(extracted.Contact?.Email))
        {
            missing.Add("Contact Email");
            suggestions.Add("Add a professional email address in the resume header.");
        }
        if (string.IsNullOrWhiteSpace(extracted.Contact?.Phone))
        {
            missing.Add("Phone Number");
        }
        if ((extracted.Education ?? []).Count == 0)
        {
            missing.Add("Education");
            suggestions.Add("Include an Education section with your degree, institution, and graduation year.");
        }
        if ((extracted.Skills ?? []).Count == 0)
        {
            missing.Add("Skills");
            suggestions.Add("Add a dedicated Skills section grouping languages, frameworks, and tools.");
        }
        if ((extracted.Projects ?? []).Count == 0)
        {
            missing.Add("Projects");
            suggestions.Add("List 2–3 concrete projects with the technologies used and outcomes achieved.");
        }
        if ((extracted.Experience ?? []).Count == 0)
        {
            missing.Add("Experience / Internships");
            suggestions.Add("Include internships, part-time roles, or campus leadership under an Experience heading.");
        }
        if ((extracted.Certifications ?? []).Count == 0)
        {
            missing.Add("Certifications");
        }

        if (extracted.WordCount < 120)
        {
            unclear.Add($"Resume text is very brief ({extracted.WordCount} words), which may omit key details or indicate an image-heavy PDF.");
            suggestions.Add("Ensure your PDF uses selectable text (not scanned images) and expand project/experience bullets.");
        }

        if (extracted.PageCount > 2)
        {
            unclear.Add($"Resume spans {extracted.PageCount} pages; student and early-career resumes are usually clearest on 1 page.");
            suggestions.Add("Trim older or repetitive bullets to keep the resume concise (1–2 pages).");
        }

        var hasMetrics = MetricsRegex().IsMatch(rawText);
        if (!hasMetrics && (extracted.Projects.Count > 0 || extracted.Experience.Count > 0))
        {
            unclear.Add("No quantifiable outcomes or metrics (such as percentages, counts, or speedups) were detected.");
            suggestions.Add("Add measurable results to your experience and project bullets (e.g., 'Reduced load time by 30%').");
        }

        if (string.IsNullOrWhiteSpace(extracted.Contact.Github) && string.IsNullOrWhiteSpace(extracted.Contact.Linkedin))
        {
            unclear.Add("Neither a GitHub nor LinkedIn profile link was detected.");
            suggestions.Add("Add links to your GitHub portfolio or LinkedIn profile so recruiters can review your work.");
        }

        if (extracted.Skills.Count is > 0 and < 4)
        {
            unclear.Add($"Only {extracted.Skills.Count} skills were identified; your technical breadth may appear unclear.");
            suggestions.Add("List specific tools, languages, and frameworks you have used in coursework or projects.");
        }

        if (suggestions.Count == 0)
        {
            suggestions.Add("Core sections and measurable details are present. Tailor your summary and top project bullets to each target role.");
        }

        return (missing, unclear, suggestions);
    }

    public CareerMatchResultDto MatchResumeToRole(IEnumerable<string> skills, string targetRole)
    {
        var normalizedRole = targetRole.Trim();
        string? matchedRubricKey = null;

        foreach (var roleName in RoleSkillRubrics.Keys)
        {
            if (string.Equals(roleName, normalizedRole, StringComparison.OrdinalIgnoreCase))
            {
                matchedRubricKey = roleName;
                break;
            }
        }

        if (matchedRubricKey is null)
        {
            var roleLower = normalizedRole.ToLowerInvariant();
            foreach (var roleName in RoleSkillRubrics.Keys)
            {
                if (roleName.ToLowerInvariant().Split(' ').Any(word => roleLower.Contains(word, StringComparison.Ordinal)))
                {
                    matchedRubricKey = roleName;
                    break;
                }
            }
        }

        var expectedSkills = matchedRubricKey is not null
            ? RoleSkillRubrics[matchedRubricKey]
            : RoleSkillRubrics["Full Stack Developer"];

        var studentLower = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        foreach (var s in skills)
        {
            var trimmed = (s ?? string.Empty).Trim();
            if (trimmed.Length > 0 && !studentLower.ContainsKey(trimmed))
            {
                studentLower[trimmed] = trimmed;
            }
        }

        var expectedSet = expectedSkills.ToHashSet(StringComparer.OrdinalIgnoreCase);
        var matched = expectedSkills.Where(s => studentLower.ContainsKey(s)).ToList();
        var missing = expectedSkills.Where(s => !studentLower.ContainsKey(s)).ToList();
        var additional = studentLower.Values.Where(s => !expectedSet.Contains(s)).Take(12).ToList();

        var coverage = expectedSkills.Length > 0
            ? (int)Math.Round((double)matched.Count / expectedSkills.Length * 100.0, MidpointRounding.ToEven)
            : 0;

        var recommendations = new List<string>();
        if (missing.Count > 0)
        {
            recommendations.Add($"Prioritize building hands-on experience with {string.Join(", ", missing.Take(4))}, which commonly appear in {normalizedRole} job descriptions.");
            recommendations.Add($"Add a portfolio project demonstrating {missing[0]} and describe the concrete outcome on your resume.");
        }
        else
        {
            recommendations.Add($"Your listed skills cover all {expectedSkills.Length} baseline skills tracked for {normalizedRole}. Emphasize depth and measurable project impact.");
        }

        if (matched.Count > 0)
        {
            recommendations.Add($"Highlight your matched strengths ({string.Join(", ", matched.Take(4))}) prominently near the top of your resume.");
        }

        if (matchedRubricKey is null)
        {
            recommendations.Add($"No exact built-in rubric exists for '{normalizedRole}', so baseline Full Stack engineering skills were used for comparison.");
        }

        return new CareerMatchResultDto(
            TargetRole: normalizedRole,
            MatchedSkills: matched,
            MissingSkills: missing,
            AdditionalSkills: additional,
            CoveragePercentage: coverage,
            ExpectedSkillCount: expectedSkills.Length,
            Recommendations: recommendations);
    }

    public byte[] RenderResumePdf(string title, string template, ResumeContentDto content)
    {
        if (Interlocked.Exchange(ref _questPdfLicenseInitialized, 1) == 0)
        {
            QuestPDF.Settings.License = LicenseType.Community;
        }

        var tpl = template is "graduate" or "compact" ? "graduate" : (template == "modern" ? "modern" : "classic");
        var personal = content.Personal ?? new PersonalDetailsDto();
        var displayName = !string.IsNullOrWhiteSpace(personal.FullName)
            ? personal.FullName.Trim()
            : (!string.IsNullOrWhiteSpace(title) ? title.Trim() : "CareerMind Resume");

        var primaryContact = new[] { personal.Email, personal.Phone, personal.Location }
            .Where(s => !string.IsNullOrWhiteSpace(s))
            .Select(s => s.Trim())
            .ToList();
        var profileLinks = new[] { personal.Linkedin, personal.Github, personal.Portfolio }
            .Where(s => !string.IsNullOrWhiteSpace(s))
            .Select(s => s.Trim())
            .ToList();

        var accentHex = tpl == "modern" ? "#1E3A8A" : "#111827";

        return Document.Create(container =>
        {
            container.Page(page =>
            {
                page.Size(PageSizes.A4);
                page.Margin(36);
                page.DefaultTextStyle(x => x.FontSize(10).FontColor(Colors.Grey.Darken4));

                page.Content().Column(col =>
                {
                    col.Spacing(8);

                    // Header
                    col.Item().Column(header =>
                    {
                        var nameText = header.Item().Text(displayName).FontSize(18).Bold().FontColor(accentHex);
                        if (tpl == "classic") nameText.AlignCenter();

                        if (!string.IsNullOrWhiteSpace(personal.Headline))
                        {
                            var hl = header.Item().Text(personal.Headline.Trim()).FontSize(10.5f).FontColor(Colors.Grey.Darken2);
                            if (tpl == "classic") hl.AlignCenter();
                        }

                        if (primaryContact.Count > 0)
                        {
                            var ct = header.Item().Text(string.Join("  |  ", primaryContact)).FontSize(9).FontColor(Colors.Grey.Darken2);
                            if (tpl == "classic") ct.AlignCenter();
                        }

                        if (profileLinks.Count > 0)
                        {
                            var lt = header.Item().Text(string.Join("  |  ", profileLinks)).FontSize(8.5f).FontColor(Colors.Grey.Darken1);
                            if (tpl == "classic") lt.AlignCenter();
                        }
                    });

                    col.Item().LineHorizontal(1).LineColor(accentHex);

                    void AddSectionHeading(string heading)
                    {
                        col.Item().PaddingTop(4).Column(sh =>
                        {
                            sh.Item().Text(heading.ToUpperInvariant()).FontSize(10.5f).Bold().FontColor(accentHex);
                            sh.Item().LineHorizontal(0.5f).LineColor(Colors.Grey.Lighten1);
                        });
                    }

                    // Summary
                    if (!string.IsNullOrWhiteSpace(content.Summary))
                    {
                        AddSectionHeading("Professional Summary");
                        col.Item().Text(content.Summary.Trim()).FontSize(9.5f);
                    }

                    // Education
                    var validEdu = (content.Education ?? [])
                        .Where(e => !string.IsNullOrWhiteSpace(e.Institution) || !string.IsNullOrWhiteSpace(e.Degree) || !string.IsNullOrWhiteSpace(e.FieldOfStudy))
                        .ToList();
                    if (validEdu.Count > 0)
                    {
                        AddSectionHeading("Education");
                        foreach (var edu in validEdu)
                        {
                            var degreeLine = string.Join(" in ", new[] { edu.Degree, edu.FieldOfStudy }.Where(s => !string.IsNullOrWhiteSpace(s)).Select(s => s.Trim()));
                            var primary = !string.IsNullOrWhiteSpace(degreeLine) ? degreeLine : edu.Institution.Trim();
                            col.Item().Row(row =>
                            {
                                row.RelativeItem().Text(primary).Bold();
                                if (!string.IsNullOrWhiteSpace(edu.GraduationYear))
                                {
                                    row.AutoItem().Text(edu.GraduationYear.Trim()).FontSize(9).FontColor(Colors.Grey.Darken1);
                                }
                            });
                            var subParts = new List<string>();
                            if (!string.IsNullOrWhiteSpace(degreeLine) && !string.IsNullOrWhiteSpace(edu.Institution))
                                subParts.Add(edu.Institution.Trim());
                            if (!string.IsNullOrWhiteSpace(edu.Gpa))
                                subParts.Add($"GPA: {edu.Gpa.Trim()}");
                            if (subParts.Count > 0)
                            {
                                col.Item().Text(string.Join("  |  ", subParts)).FontSize(9).FontColor(Colors.Grey.Darken2);
                            }
                        }
                    }

                    // Skills
                    var skillGroups = GroupSkills(content.Skills);
                    if (skillGroups.Count > 0)
                    {
                        AddSectionHeading(tpl == "graduate" ? "Skills" : "Technical Skills");
                        foreach (var (label, items) in skillGroups)
                        {
                            col.Item().Text(t =>
                            {
                                if (!string.IsNullOrEmpty(label))
                                {
                                    t.Span($"{label}: ").Bold();
                                }
                                t.Span(string.Join(", ", items));
                            });
                        }
                    }

                    // Experience
                    var validExp = (content.Experience ?? [])
                        .Where(e => !string.IsNullOrWhiteSpace(e.Role) || !string.IsNullOrWhiteSpace(e.Organization))
                        .ToList();
                    if (validExp.Count > 0)
                    {
                        AddSectionHeading("Experience");
                        foreach (var exp in validExp)
                        {
                            var heading = string.Join(" — ", new[] { exp.Role, exp.Organization }.Where(s => !string.IsNullOrWhiteSpace(s)).Select(s => s.Trim()));
                            col.Item().Row(row =>
                            {
                                row.RelativeItem().Text(heading).Bold();
                                if (!string.IsNullOrWhiteSpace(exp.Duration))
                                {
                                    row.AutoItem().Text(exp.Duration.Trim()).FontSize(9).FontColor(Colors.Grey.Darken1);
                                }
                            });
                            RenderDescription(col, exp.Description);
                        }
                    }

                    // Projects
                    var validProj = (content.Projects ?? [])
                        .Where(p => !string.IsNullOrWhiteSpace(p.Name) || !string.IsNullOrWhiteSpace(p.Description))
                        .ToList();
                    if (validProj.Count > 0)
                    {
                        AddSectionHeading("Projects");
                        foreach (var proj in validProj)
                        {
                            col.Item().Row(row =>
                            {
                                row.RelativeItem().Text(string.IsNullOrWhiteSpace(proj.Name) ? "Project" : proj.Name.Trim()).Bold();
                                if (!string.IsNullOrWhiteSpace(proj.TechStack))
                                {
                                    row.AutoItem().Text(proj.TechStack.Trim()).FontSize(9).FontColor(Colors.Grey.Darken1);
                                }
                            });
                            RenderDescription(col, proj.Description);
                        }
                    }

                    // Certifications
                    var validCerts = (content.Certifications ?? [])
                        .Where(c => !string.IsNullOrWhiteSpace(c.Name))
                        .ToList();
                    if (validCerts.Count > 0)
                    {
                        AddSectionHeading("Certifications");
                        foreach (var cert in validCerts)
                        {
                            var line = string.Join(" — ", new[] { cert.Name, cert.Issuer, cert.Year }.Where(s => !string.IsNullOrWhiteSpace(s)).Select(s => s.Trim()));
                            col.Item().Text($"• {line}").FontSize(9.5f);
                        }
                    }
                });
            });
        }).GeneratePdf();
    }

    public int GetPdfPageCount(byte[] pdfBytes)
    {
        try
        {
            using var doc = PdfDocument.Open(pdfBytes);
            return Math.Max(1, doc.NumberOfPages);
        }
        catch
        {
            throw new ApiException("Unable to inspect PDF pages.", StatusCodes.Status502BadGateway, "PDF_META_FAILED");
        }
    }

    public byte[] RenderPdfPageToPng(byte[] pdfBytes, int pageNumber, double zoom = 1.0)
    {
        var pageCount = GetPdfPageCount(pdfBytes);
        if (pageNumber < 1 || pageNumber > pageCount)
        {
            throw new ApiException(
                $"Requested page {pageNumber} is out of range (1-{pageCount}).",
                StatusCodes.Status404NotFound,
                "PAGE_OUT_OF_RANGE");
        }

        var clampedZoom = Math.Clamp(zoom, 0.5, 2.5);
        var dpi = (int)Math.Round(108.0 * clampedZoom);

        try
        {
            if (OperatingSystem.IsWindows() || OperatingSystem.IsLinux() || OperatingSystem.IsMacOS())
            {
                using var output = new MemoryStream();
                Conversion.SavePng(output, pdfBytes, page: pageNumber - 1, options: new RenderOptions(Dpi: dpi));
                return output.ToArray();
            }

            throw new ApiException("PDF page preview rendering is not supported on this host OS.", StatusCodes.Status502BadGateway, "PDF_RENDER_UNSUPPORTED");
        }
        catch (ApiException)
        {
            throw;
        }
        catch
        {
            throw new ApiException("Unable to render PDF page preview.", StatusCodes.Status502BadGateway, "PDF_RENDER_FAILED");
        }
    }

    public string SanitizeFileName(string fileName)
    {
        var parts = (fileName ?? "resume.pdf").Split(['/', '\\']);
        var baseName = parts.LastOrDefault()?.Trim();
        if (string.IsNullOrEmpty(baseName)) baseName = "resume.pdf";
        var cleaned = UnsafeFileNameRegex().Replace(baseName, "_");
        if (!cleaned.EndsWith(".pdf", StringComparison.OrdinalIgnoreCase))
        {
            cleaned += ".pdf";
        }
        return cleaned.Length <= 100 ? cleaned : cleaned[..100];
    }

    private static void RenderDescription(ColumnDescriptor col, string? description)
    {
        if (string.IsNullOrWhiteSpace(description)) return;
        var lines = description
            .Split(['\r', '\n'], StringSplitOptions.RemoveEmptyEntries)
            .Select(l => Regex.Replace(l.Trim(), @"^[\-\*\u2022\u2023\u25E6]+\s*", string.Empty))
            .Where(l => l.Length > 0)
            .ToList();

        if (lines.Count <= 1)
        {
            col.Item().Text(lines.Count == 1 ? lines[0] : description.Trim()).FontSize(9.5f);
            return;
        }

        foreach (var bullet in lines)
        {
            col.Item().PaddingLeft(10).Text($"• {bullet}").FontSize(9.5f);
        }
    }

    private static List<(string Label, List<string> Items)> GroupSkills(List<string>? skills)
    {
        var cleaned = (skills ?? []).Where(s => !string.IsNullOrWhiteSpace(s)).Select(s => s.Trim()).ToList();
        if (cleaned.Count == 0) return [];
        if (cleaned.Count < 6) return [(string.Empty, cleaned)];

        var langs = new List<string>();
        var frameworks = new List<string>();
        var dataCloud = new List<string>();
        var other = new List<string>();

        foreach (var s in cleaned)
        {
            if (LanguageSkills.Contains(s)) langs.Add(s);
            else if (FrameworkSkills.Contains(s)) frameworks.Add(s);
            else if (DataCloudSkills.Contains(s)) dataCloud.Add(s);
            else other.Add(s);
        }

        var groups = new List<(string, List<string>)>();
        if (langs.Count > 0) groups.Add(("Languages", langs));
        if (frameworks.Count > 0) groups.Add(("Frameworks & Libraries", frameworks));
        if (dataCloud.Count > 0) groups.Add(("Databases, Cloud & Tools", dataCloud));
        if (other.Count > 0) groups.Add(("Core & Additional Skills", other));

        return groups.Count <= 1 ? [(string.Empty, cleaned)] : groups;
    }

    private static ExtractedContactDto ExtractContact(string rawText)
    {
        var email = EmailRegex().Match(rawText);
        var phone = PhoneRegex().Match(rawText);
        var linkedin = LinkedinRegex().Match(rawText);
        var github = GithubRegex().Match(rawText);

        string? candidateName = null;
        var lines = rawText.Split(['\r', '\n'], StringSplitOptions.RemoveEmptyEntries)
            .Select(l => l.Trim())
            .Where(l => l.Length > 0)
            .Take(4);

        foreach (var line in lines)
        {
            var words = line.Split(' ', StringSplitOptions.RemoveEmptyEntries);
            if (!line.Contains('@') &&
                !line.Contains("http", StringComparison.OrdinalIgnoreCase) &&
                !Regex.IsMatch(line, @"\d{4}") &&
                words.Length is >= 2 and <= 5 &&
                line.Length <= 55)
            {
                candidateName = line;
                break;
            }
        }

        return new ExtractedContactDto(
            Name: candidateName,
            Email: email.Success ? email.Value : null,
            Phone: phone.Success ? phone.Value.Trim() : null,
            Linkedin: linkedin.Success ? linkedin.Value : null,
            Github: github.Success ? github.Value : null,
            Portfolio: null);
    }

    private static Dictionary<string, List<string>> SplitSections(string rawText)
    {
        var sections = new Dictionary<string, List<string>>(StringComparer.Ordinal)
        {
            ["education"] = [],
            ["skills"] = [],
            ["projects"] = [],
            ["experience"] = [],
            ["certifications"] = [],
            ["summary"] = []
        };

        string? currentSection = null;
        foreach (var rawLine in rawText.Split(['\r', '\n']))
        {
            var line = rawLine.Trim();
            if (line.Length == 0) continue;

            var cleanedHeading = Regex.Replace(line, @"[:\-|•]+$", string.Empty).Trim();
            string? matchedHeading = null;
            if (cleanedHeading.Length <= 45)
            {
                foreach (var (name, pattern) in SectionHeadingPatterns)
                {
                    if (pattern.IsMatch(cleanedHeading))
                    {
                        matchedHeading = name;
                        break;
                    }
                }
            }

            if (matchedHeading is not null)
            {
                currentSection = matchedHeading;
                var colonIdx = line.IndexOf(':');
                if (colonIdx >= 0 && colonIdx + 1 < line.Length)
                {
                    var remainder = line[(colonIdx + 1)..].Trim();
                    if (remainder.Length > 0) sections[currentSection].Add(remainder);
                }
                continue;
            }

            if (currentSection is not null)
            {
                sections[currentSection].Add(line);
            }
        }

        return sections;
    }

    private static List<string> ExtractSkills(string rawText, List<string> skillLines)
    {
        var found = new List<string>();
        var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

        void AddSkill(string candidate)
        {
            var cleaned = candidate.Trim('•', '-', '*', ' ', '\t');
            if (cleaned.Length is > 1 and <= 45 && seen.Add(cleaned))
            {
                found.Add(cleaned);
            }
        }

        foreach (var rawLine in skillLines)
        {
            var line = rawLine.Contains(':') ? rawLine[(rawLine.IndexOf(':') + 1)..] : rawLine;
            foreach (var token in Regex.Split(line, @"[,|•/]+"))
            {
                var trimmed = token.Trim();
                if (trimmed.Length > 0 && trimmed.Split(' ', StringSplitOptions.RemoveEmptyEntries).Length <= 4)
                {
                    AddSkill(trimmed);
                }
            }
        }

        foreach (var known in KnownSkills)
        {
            var pattern = @"(?<!\w)" + Regex.Escape(known) + @"(?!\w)";
            if (Regex.IsMatch(rawText, pattern, RegexOptions.IgnoreCase))
            {
                AddSkill(known);
            }
        }

        return found;
    }
}
