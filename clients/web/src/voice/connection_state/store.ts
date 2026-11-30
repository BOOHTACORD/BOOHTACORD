import { defineStore } from 'pinia'
import { createVoiceConnectionOwner } from '../attempt_owner/controller'

export const useVoiceConnectionStore = defineStore('voice-connection', createVoiceConnectionOwner)
