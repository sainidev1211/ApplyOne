import {
  IsString,
  IsOptional,
  IsBoolean,
  IsNumber,
  IsArray,
  IsEnum,
  ArrayMaxSize,
  MaxLength,
  Min,
  Max,
} from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { EmploymentType } from '@prisma/client';

export class UpdatePreferencesDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(30)
  @IsString({ each: true })
  @MaxLength(100,{each:true})
  preferredRoles?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(30)
  @IsString({ each: true })
  @MaxLength(100,{each:true})
  preferredLocations?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(30)
  @IsString({ each: true })
  @MaxLength(100,{each:true})
  preferredIndustries?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(30)
  @IsString({ each: true })
  @MaxLength(100,{each:true})
  preferredCompanySize?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  openToRemote?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  openToHybrid?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  openToOnsite?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsArray()
  @IsEnum(EmploymentType, { each: true })
  employmentTypes?: EmploymentType[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber({allowNaN:false,allowInfinity:false})
  @Min(0)
  @Max(1000000000)
  minimumSalary?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber({allowNaN:false,allowInfinity:false})
  @Min(0)
  @Max(1000000000)
  maximumSalary?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  salaryCurrency?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  visaSponsorshipNeeded?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  preferredExperience?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  preferredShift?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  automationEnabled?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  dailyEmailAlerts?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  applicationAlerts?: boolean;
}
