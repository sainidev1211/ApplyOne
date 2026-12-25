import {Controller,Post,Get,Body} from '@nestjs/common';
import {ApiTags,ApiOperation} from '@nestjs/swagger';
import {accessView,answer,lastUserMessage} from './plan-assistant.js';
@ApiTags('Public Chat')
@Controller('chat/public')
export class PublicChatController{
 @Get('access') access(){return accessView(null,false);}
 @Post() @ApiOperation({summary:'Read-only public ApplyOne help and current pricing'})
 handlePublicChat(@Body() body:any){return answer(lastUserMessage(body),accessView(null,false));}
}
