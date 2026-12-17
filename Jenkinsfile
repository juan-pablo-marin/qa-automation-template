// Declarative pipeline: everything runs in containers, so the agent only needs Docker.
// Plugins used: Pipeline, Docker Pipeline, JUnit, HTML Publisher, Credentials Binding,
// and SonarQube Scanner (only when RUN_SONAR is checked).
pipeline {
  agent any

  options {
    timestamps()
    timeout(time: 30, unit: 'MINUTES')
    buildDiscarder(logRotator(numToKeepStr: '20'))
    disableConcurrentBuilds()
  }

  parameters {
    choice(name: 'K6_PROFILE', choices: ['smoke', 'load'], description: 'k6 load profile')
    booleanParam(name: 'RUN_SECURITY', defaultValue: true, description: 'OWASP ZAP baseline scan')
    booleanParam(name: 'RUN_SONAR', defaultValue: false, description: 'SonarQube analysis (needs a server named "sonarqube" in Jenkins)')
    booleanParam(name: 'RUN_AI_SUMMARY', defaultValue: false, description: 'Summarize results with Claude (needs the ANTHROPIC_API_KEY credential)')
  }

  environment {
    COMPOSE_PROJECT_NAME = "qa-${env.BUILD_NUMBER}"
    PROFILE = "${params.K6_PROFILE}"
  }

  stages {
    stage('Unit tests') {
      agent {
        docker { image 'node:22-alpine'; reuseNode true }
      }
      steps {
        dir('sample-app') {
          sh 'mkdir -p coverage && npm run test:coverage'
        }
      }
    }

    stage('Start application') {
      steps {
        sh 'docker compose up -d --build --wait sample-app'
      }
    }

    stage('API, UI and performance') {
      steps {
        sh 'docker compose --profile test build qa-runner'
        sh 'docker compose run --rm qa-runner'
      }
    }

    stage('Security scan') {
      when { expression { params.RUN_SECURITY } }
      steps {
        sh 'docker compose --profile security run --rm zap'
      }
    }

    stage('SonarQube') {
      when { expression { params.RUN_SONAR } }
      steps {
        withSonarQubeEnv('sonarqube') {
          sh '''
            docker run --rm --network host -e SONAR_HOST_URL -e SONAR_TOKEN \
              -v "$PWD:/usr/src" sonarsource/sonar-scanner-cli
          '''
        }
      }
    }

    stage('AI summary') {
      when { expression { params.RUN_AI_SUMMARY } }
      steps {
        withCredentials([string(credentialsId: 'ANTHROPIC_API_KEY', variable: 'ANTHROPIC_API_KEY')]) {
          sh 'docker compose run --rm -e ANTHROPIC_API_KEY qa-runner summary'
        }
      }
    }
  }

  post {
    always {
      junit allowEmptyResults: true, testResults: 'qa/reports/api/junit.xml, qa/reports/ui/junit.xml'
      publishHTML(target: [reportName: 'API report', reportDir: 'qa/reports/api', reportFiles: 'newman.html',
                           keepAll: true, alwaysLinkToLastBuild: true, allowMissing: true])
      publishHTML(target: [reportName: 'UI report', reportDir: 'qa/reports/ui/html', reportFiles: 'index.html',
                           keepAll: true, alwaysLinkToLastBuild: true, allowMissing: true])
      publishHTML(target: [reportName: 'Security report', reportDir: 'qa/reports/security', reportFiles: 'zap.html',
                           keepAll: true, alwaysLinkToLastBuild: true, allowMissing: true])
      archiveArtifacts artifacts: 'qa/reports/**', allowEmptyArchive: true
      sh 'docker compose --profile test --profile security down -v --remove-orphans || true'
    }
  }
}
