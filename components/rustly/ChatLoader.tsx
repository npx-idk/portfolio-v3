"use client"

import dynamic from "next/dynamic"

/** Chat is only for signed-in learners, so its code is split off the guest pages. */
const Chat = dynamic(() => import("./Chat"))

export default Chat
