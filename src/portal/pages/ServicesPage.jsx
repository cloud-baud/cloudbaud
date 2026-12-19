import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Cloud, Database, Code, Shield, CheckCircle } from 'lucide-react';
import { Button } from '@/shared/ui/button';

const ServicesPage = () => {
  const services = [
    {
      icon: Cloud,
      title: 'Platforms Engineering',
      description: 'Build resilient Azure and AWS landing zones, production Kubernetes (AKS/EKS) clusters, modular Terraform/Bicep IaC, OpenTelemetry observability, and Cloud FinOps cost governance.',
      features: [
        'Azure & AWS Enterprise Landing Zones',
        'Kubernetes (AKS / EKS) & Serverless Containers',
        'Terraform, OpenTofu & Bicep IaC',
        'Keyless OIDC CI/CD & GitOps',
        'OpenTelemetry Observability & FinOps'
      ],
      technologies: ['Azure', 'AWS', 'Kubernetes', 'Terraform', 'Bicep'],
      link: '/capabilities/platforms-engineering'
    },
    {
      icon: Database,
      title: 'Data Engineering',
      description: 'Turn fragmented operational feeds into governed, AI-ready Lakehouses using Microsoft Fabric OneLake, Azure Databricks, Snowflake, Spark Streaming, and Unity Catalog.',
      features: [
        'Microsoft Fabric & OneLake Implementation',
        'Databricks Unity Catalog Governance',
        'Apache Spark & Structured Streaming',
        'Snowflake, BigQuery & Cloud Warehousing',
        'Data Quality, Lineage & PII Privacy'
      ],
      technologies: ['Microsoft Fabric', 'Databricks', 'Snowflake', 'PySpark', 'dbt'],
      link: '/capabilities/data-engineering'
    },
    {
      icon: Code,
      title: 'App Development (Web & Mobile)',
      description: 'Deliver responsive React/Next.js web applications, Node/Python/.NET APIs, and native or cross-platform mobile apps for iOS and Android from a unified engineering core.',
      features: [
        'React, Next.js & TypeScript Web Apps',
        'Native iOS (Swift) & Android (Kotlin) Mobile Apps',
        'Cross-Platform React Native, Flutter & .NET MAUI',
        'Node.js, Python FastAPI & .NET 8 APIs',
        'Hub-Spoke Multi-Tenant SaaS & Mobile CI/CD'
      ],
      technologies: ['React', 'Next.js', 'React Native', 'Swift / Kotlin', 'FastAPI'],
      link: '/capabilities/app-development'
    },
    {
      icon: Shield,
      title: 'Cybersecurity',
      description: 'Protect identities, cloud infrastructure, and customer data with Zero Trust Entra ID federation, Cloud Security Posture Management (CSPM), Microsoft Sentinel SIEM/SOC, and DevSecOps automation.',
      features: [
        'Zero Trust IAM & Entra ID OIDC / MFA',
        'Cloud Security Posture (Defender / AWS Security Hub)',
        'Microsoft Sentinel SIEM & SOAR Operations',
        'DevSecOps SAST, SBOM & Container Scanning',
        'SOC 2, HIPAA, PCI-DSS & StateRAMP Compliance'
      ],
      technologies: ['Entra ID', 'Microsoft Sentinel', 'Defender for Cloud', 'Key Vault', 'Trivy'],
      link: '/capabilities/cybersecurity'
    }
  ];

  return (
    <div className="min-h-screen bg-[#0e071a] text-white">
      {/* Hero Section */}
      <section className="py-20 px-4 sm:px-6 lg:px-8">
        <div className="max-w-7xl mx-auto text-center">
          <h1 className="text-5xl md:text-6xl font-bold mb-6">
            Our{' '}
            <span className="bg-gradient-to-r from-brand-blue to-brand-aqua bg-clip-text text-transparent">
              Services
            </span>
          </h1>
          <p className="text-xl text-gray-400 max-w-3xl mx-auto">
            Four integrated engineering pillars aligned with our Corporate Trainings: Platforms Engineering,
            Data Engineering, App Development (Web &amp; Mobile), and Cybersecurity.
          </p>
        </div>
      </section>

      {/* Services Grid */}
      <section className="py-20 px-4 sm:px-6 lg:px-8">
        <div className="max-w-7xl mx-auto space-y-20">
          {services.map((service, index) => (
            <div
              key={index}
              className={`grid grid-cols-1 lg:grid-cols-2 gap-12 items-center ${index % 2 === 1 ? 'lg:grid-flow-col-dense' : ''
                }`}
            >
              {/* Content */}
              <div className={index % 2 === 1 ? 'lg:col-start-2' : ''}>
                <div className="w-16 h-16 bg-gradient-to-r from-[#5b21b6] to-[#381850] rounded-2xl flex items-center justify-center mb-6">
                  <service.icon className="h-8 w-8 text-white" />
                </div>

                <h2 className="text-3xl md:text-4xl font-bold mb-6 text-white">
                  {service.title}
                </h2>

                <p className="text-gray-400 text-lg mb-8 leading-relaxed">
                  {service.description}
                </p>

                {/* Features */}
                <div className="mb-8">
                  <h3 className="text-xl font-semibold mb-4 text-white">Key Capabilities</h3>
                  <ul className="space-y-3">
                    {service.features.map((feature, featureIndex) => (
                      <li key={featureIndex} className="flex items-center text-gray-300">
                        <CheckCircle className="h-5 w-5 text-green-400 mr-3 flex-shrink-0" />
                        {feature}
                      </li>
                    ))}
                  </ul>
                </div>

                {/* Technologies */}
                <div className="mb-8">
                  <h3 className="text-xl font-semibold mb-4 text-white">Technologies</h3>
                  <div className="flex flex-wrap gap-2">
                    {service.technologies.map((tech, techIndex) => (
                      <span
                        key={techIndex}
                        className="px-3 py-1 bg-slate-800 border border-slate-700 rounded-full text-sm text-gray-300"
                      >
                        {tech}
                      </span>
                    ))}
                  </div>
                </div>

                <Button
                  asChild
                  className="bg-gradient-to-r from-[#5b21b6] to-[#381850] hover:from-[#4c1d95] hover:to-[#2b1240] text-white"
                >
                  <Link to={service.link || "/contact"}>
                    {service.link ? 'Explore Service' : 'Get Started'}
                    <ArrowRight className="ml-2 h-4 w-4" />
                  </Link>
                </Button>
              </div>

              {/* Visual */}
              <div className={`${index % 2 === 1 ? 'lg:col-start-1' : ''} relative`}>
                <div className="aspect-square bg-gradient-to-br from-[#5b21b6]/25 to-[#381850]/35 rounded-3xl border border-[#4c1d95]/50 flex items-center justify-center">
                  <service.icon className="h-32 w-32 text-purple-300 opacity-80" />
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* CTA Section */}
      <section className="py-20 px-4 sm:px-6 lg:px-8">
        <div className="max-w-4xl mx-auto text-center">
          <h2 className="text-4xl md:text-5xl font-bold mb-6">
            Ready to{' '}
            <span className="bg-gradient-to-r from-brand-blue to-brand-aqua bg-clip-text text-transparent">
              get started
            </span>
            ?
          </h2>
          <p className="text-gray-400 text-lg mb-10 max-w-2xl mx-auto">
            Let's discuss your project requirements and how our expertise can help you achieve your goals.
          </p>
          <Button
            asChild
            size="lg"
            className="bg-gradient-to-r from-[#5b21b6] to-[#381850] hover:from-[#4c1d95] hover:to-[#2b1240] text-white px-8 py-3 rounded-full"
          >
            <Link to="/contact">
              Schedule a Consultation
              <ArrowRight className="ml-2 h-4 w-4" />
            </Link>
          </Button>
        </div>
      </section>
    </div>
  );
};

export default ServicesPage;


