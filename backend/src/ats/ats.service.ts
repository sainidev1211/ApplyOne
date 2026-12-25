import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import * as fs from 'fs/promises';
import * as os from 'os';
import { execFile } from 'child_process';
import { promisify } from 'util';
import * as path from 'path';
import { PDFParse } from 'pdf-parse';
import { ConfigService } from '@nestjs/config';
import { User, UserDocument } from '../users/schemas/user.schema.js';
import { PrismaService } from '../database/prisma.service.js';
import { currentOfficialListing } from '../job-import/current-listing.js';
import { plainDescription } from '../job-import/plain-description.js';
import { evaluateResume } from './ats-score.js';
import { IsOptional, IsString, MaxLength } from 'class-validator';

export class AtsCheckDto {
  @IsString()
  resumeId!: string;

  @IsOptional()
  @IsString()
  @MaxLength(12000)
  jobDescription?: string;

  @IsOptional()
  @IsString()
  @MaxLength(36)
  jobId?: string;

  // Keep compatibility with the existing client request field.
  @IsOptional()
  @IsString()
  @MaxLength(12000)
  jdText?: string;
}

@Injectable()
export class AtsService {
  constructor(
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
  ) {}

  async runAtsCheck(userId: string, dto: AtsCheckDto) {
    const user = await this.userModel.findById(userId).exec();
    const resume: any = user?.resumes?.find((item: any) => item.id === dto.resumeId);
    if (!user || !resume) throw new NotFoundException('Resume not found');
    
    // Extract text directly from the database-stored resume file buffer
    const resumeText = await this.extractText(resume);
    if (resumeText.trim().length < 40) {
      throw new BadRequestException(
        'We could not extract enough text from this resume. Please upload a clear text-based PDF or DOCX resume.',
      );
    }

    let jobDescription = plainDescription(dto.jobDescription || dto.jdText || '').slice(0,12000);
    let targetSource: any = jobDescription ? { kind:'CANDIDATE_SUPPLIED',verified:false } : {kind:'NONE',verified:false};
    if(dto.jobId){
      if(dto.jobDescription || dto.jdText)throw new BadRequestException('Use the real employer listing or your pasted description, not both.');
      const listing=await currentOfficialListing(this.prisma,dto.jobId);
      if(!listing)throw new NotFoundException('The current official employer listing is unavailable.');
      if(!listing.description)throw new BadRequestException('The employer did not provide a job description. No job alignment score can be calculated.');
      jobDescription=listing.description;
      targetSource={kind:'OFFICIAL_EMPLOYER',verified:true,jobId:listing.id,title:listing.title,company:listing.company.name,url:listing.applyUrl,source:listing.sourceName,sourceRefreshedAt:listing.sourceRefreshedAt,descriptionTruncated:listing.descriptionTruncated};
    }
    const analysis = { ...evaluateResume(resumeText, jobDescription), targetSource, analysisDate: new Date() };

    resume.extractedText = resumeText;
    resume.atsAnalysis = analysis;
    resume.updatedAt = new Date();
    await user.save();

    return analysis;
  }

  async getHistory(userId: string) {
    const user = await this.userModel.findById(userId).lean().exec();
    return (user?.resumes || [])
      .filter((resume: any) => resume.atsAnalysis)
      .map((resume: any) => ({
        resumeId: resume.id,
        fileName: resume.fileName,
        ...resume.atsAnalysis,
      }));
  }

  private async extractText(resume: any): Promise<string> {
    if (resume.extractedText && resume.extractedText.trim().length >= 40) {
      return resume.extractedText;
    }

    let fileBuffer: Buffer | null = null;

    // 1. Retrieve the file binary from the database
    if (resume.fileData) {
      fileBuffer = Buffer.isBuffer(resume.fileData)
        ? resume.fileData
        : Buffer.from(resume.fileData.buffer || resume.fileData);
    } else if (resume.storagePath && resume.storagePath !== 'database') {
      // 2. Fallback to legacy filesystem storage
      const uploadPath = this.config.get<string>('app.uploadPath', './uploads');
      const filePath = path.join(uploadPath, path.basename(resume.storagePath));
      try {
        fileBuffer = await fs.readFile(filePath);
      } catch (e) {
        // File not on disk
      }
    }

    if (!fileBuffer || fileBuffer.length === 0) {
      throw new BadRequestException(
        'Resume file is not available in the database. Please re-upload your resume.',
      );
    }

    const mimeType = resume.mimeType || '';
    const fileName = (resume.fileName || '').toLowerCase();

    // PDF extraction
    if (mimeType === 'application/pdf' || fileName.endsWith('.pdf')) {
      const parser = new PDFParse({ data: fileBuffer });
      try {
        const parsed = await parser.getText();
        return parsed.text || '';
      } catch (err) {
        console.error('PDF parsing error:', err);
        throw new BadRequestException('Could not extract text from the uploaded PDF resume.');
      } finally {
        await parser.destroy();
      }
    }

    // DOCX extraction
    if (
      mimeType.includes('wordprocessingml') ||
      mimeType.includes('docx') ||
      fileName.endsWith('.docx')
    ) {
      const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'applyone-ats-'));
      const tempPath = path.join(directory, 'resume.docx');
      try {
        await fs.writeFile(tempPath, fileBuffer, { mode: 0o600 });
        const { stdout } = await promisify(execFile)('unzip', ['-p', tempPath, 'word/document.xml'], { maxBuffer: 2 * 1024 * 1024, timeout: 10000 });
        return stdout
          .replace(/<w:tab\/>/g, ' ')
          .replace(/<w:br\s*\/?>/g, '\n')
          .replace(/<\/w:p>/g, '\n')
          .replace(/<[^>]+>/g, ' ')
          .replace(/[^\S\r\n]+/g, ' ')
          .trim();
      } catch (err) {
        console.error('DOCX parsing error:', err);
        throw new BadRequestException('Could not extract text from DOCX resume.');
      } finally {
        await fs.rm(directory, { recursive: true, force: true }).catch(() => {});
      }
    }

    if (mimeType === 'application/msword' || fileName.endsWith('.doc')) {
      throw new BadRequestException(
        'Legacy .doc format is not supported for ATS text analysis. Please convert to PDF or .docx.',
      );
    }

    // Fallback: UTF-8 text
    return fileBuffer.toString('utf8');
  }

}
