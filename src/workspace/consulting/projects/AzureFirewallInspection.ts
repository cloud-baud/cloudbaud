export const AzureFirewallInspection = {
  company: "Large Wholesale Outfit",
  role: "Azure Platform Architect",
  dates: "2025 - WMS Readiness",
  headline: "HighJump WMS for Big & Bulky - Hub-Spoke Firewall Premium TLS Inspection Remediation - Python Only",
  context: "Anonymized enterprise - 500+ distribution sites, HighJump WMS 2022+ for Big & Bulky (150lb+ appliances/furniture, dim weight, LTL, white-glove), Hub VNet with Firewall Premium, Spokes: App Service Python, Functions Python, Container Apps Python, AKS Python. Blanket TLS inspection enabled for all internet-bound per InfoSec. No client confidential data - representative enterprise pattern.",
  rcas: [
    {
      id: 1,
      rca: "Entra ID auth fail - OIDC/OAuth/MSAL",
      wmsImpact: "Forklift tablet + yard driver login fails. HighJump web + RF guns use MSAL to login.microsoftonline.com. After inspection, CERTIFICATE_VERIFY_FAILED. Driver can't login to big & bulky wave - truck sits at dock."
    },
    {
      id: 2,
      rca: "Azure SDK REST fail - Storage/KeyVault/SQL/ServiceBus",
      wmsImpact: "Slotting and LTL rate shop fails. Python FastAPI slotting service calls *.core.windows.net for item dim photos, *.servicebus.windows.net for carrier events, Key Vault for LTL signing cert. SDK fails UNABLE_TO_GET_ISSUER_CERT_LOCALLY - wave can't release."
    },
    {
      id: 3,
      rca: "Trust store missing Enterprise CA",
      wmsImpact: "Python dim weight engine rejects re-signed cert. HighJump big & bulky cube calculation service uses certifi bundle in App Service Linux/Functions/Container Apps that doesn't have Enterprise Root. All >150lb putaway tasks stuck in System Directed."
    },
    {
      id: 4,
      rca: "Pinning / mTLS breakage",
      wmsImpact: "White-glove delivery signature + HSM signing breaks. *.vault.azure.net with mTLS for high-value appliance chain of custody. Firewall can't forward client cert - HSM handshake fails - can't complete delivery. Requires permanent bypass - non-interceptable."
    },
    {
      id: 5,
      rca: "Platform ops never traverse VNet - misattributed",
      wmsImpact: "AKS bot for robotic big & bulky shuttle fails - blamed on Firewall. Image pulls from mcr.microsoft.com and Container Apps yard move jobs are control plane, never hit Hub Firewall. 2 days wasted troubleshooting with zero Firewall hits. Fix is Private Link, not Firewall."
    },
    {
      id: 6,
      rca: "CRL/OCSP chain validation loop",
      wmsImpact: "Enterprise CA CRL loop blocks putaway. Python service gets Enterprise CA cert, tries to validate via crl.large-wholesale.com - that CRL call itself gets inspected and re-signed - loop. Fails revocation check failed."
    },
    {
      id: 7,
      rca: "IDPS false positives after decryption",
      wmsImpact: "HighJump JSON flagged as SQLi. After decryption, IDPS sees wave JSON {length:80,width:36,height:72,weight:250,query:SELECT location...} and flags SELECT location as SQL injection. Legit big & bulky wave blocked in Alert-and-Deny. Requires signature exception."
    }
  ],
  whatIDid: [
    "Led 7 RCA analysis and built defensible Inspect vs Bypass matrix per Microsoft: Bypass Entra ID, MCR, CRL/OCSP, pinning/mTLS; Inspect business SaaS",
    "90-day Python-only manual pilot - no automation to study effectiveness: Manual upload enterprise-ca-bundle.pem to /home/site/certs, manual sitecustomize.py appending to certifi, manual App Settings REQUESTS_CA_BUNDLE/SSL_CERT_FILE/PYTHONPATH via Portal/Kudu, manual ACR build/push for Container Apps/AKS",
    "Mapped each RCA to Big & Bulky WMS impact - forklift login, dim weight, LTL rate shop, white-glove HSM - proving warehouse ops understanding, not just firewall toggles",
    "Delivered non-lab artifacts: Hub-spoke failure diagram, Excel Traffic Classification (FQDN/App/Runtime/Inspect vs Bypass/Reason), Manual Runbook with rollback, change ticket log, 7-day hypercare App Insights report with auth and SDK success >95%"
  ],
  impact: "Zero P1 for Python WMS services under inspection, >95% Entra ID auth success, >95% SDK success to Storage/Key Vault/Service Bus, defensible bypass list approved by InfoSec, decision gate for Phase 2 C#/.NET+Go conversion and Phase 3 automation",
  tech: ["Azure Firewall Premium", "Hub-Spoke", "Entra ID", "MSAL", "HighJump WMS", "Python", "FastAPI", "certifi", "App Service", "Functions", "Container Apps", "AKS", "Key Vault HSM", "Storage", "Service Bus", "Bicep - deferred"],
  phases: {
    phase1: "90-day - Python only manual - FUNDED - Prove inspect vs bypass works",
    phase2: "Future - Convert critical Python to C#/.NET + Go for enterprise-grade - PENDING FUNDING - Not client ask, my proposal",
    phase3: "Future - Automate CA distribution and policy via Bicep/Terraform/ADO - PENDING FUNDING + Phase 2"
  },
  artifacts: [
    "/artifacts/wholesale-highjump-firewall-diagram.pdf",
    "/artifacts/traffic-classification-inspect-vs-bypass.xlsx",
    "/artifacts/manual-runbook-portal-kudu-acr.md",
    "/artifacts/hypercare-app-insights-7d.pdf"
  ],
  blogSlug: "highjump-big-bulky-tls-remediation"
};

export default AzureFirewallInspection;