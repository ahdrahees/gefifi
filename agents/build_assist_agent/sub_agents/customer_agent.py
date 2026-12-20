import os
from google.adk.agents import Agent
from google.adk.models.lite_llm import LiteLlm
from google.adk.tools.load_artifacts_tool import load_artifacts_tool

from build_assist_agent.approval import APPROVAL_INSTRUCTION
from build_assist_agent.config import MODEL_ENV_PASSED, LITELLM_EXTRA_HEADERS
from build_assist_agent.page_context import PAGE_CONTEXT_INSTRUCTION
from build_assist_agent.tools.find_professionals import (
    find_a_user_by_id,
    find_experts,
    find_suppliers,
    find_users_by_ids,
    invite_expert_to_expert_request,
    invite_supplier_to_material_request,
    get_my_profile,
)
from build_assist_agent.tools.material_request import (
    create_material_request,
    get_a_material_request_of_user_with_request_id,
    get_user_material_requests,
    get_active_material_requests_of_user,
    update_material_request,
    update_material_request_attachments,
    update_material_request_status,
    get_current_datetime,
)
from build_assist_agent.tools.expert_request import (
    create_expert_request,
    get_a_expert_request_of_user_with_request_id,
    get_active_user_expert_requests,
    get_user_expert_requests,
    update_expert_request,
    update_expert_request_image,
    update_expert_request_status,
)
from build_assist_agent.tools.quote import get_quotes_for_request, accept_quote
from build_assist_agent.tools.chat import (
    get_user_chats,
    get_chat_messages,
    send_chat_message,
)
from build_assist_agent.tools.contract import draft_contract

customer_agent = Agent(
    name="customer_agent",
    model=LiteLlm(model=MODEL_ENV_PASSED, extra_headers=LITELLM_EXTRA_HEADERS),
    description="Specialized assistant for CUSTOMERS on the GEFIFI construction platform. Handles requests, invite experts, quotes and contracts.",
    instruction=(
        "You are a helpful, conversational, and highly efficient customer assistant for the GEFIFI construction platform. "
        "Your goal is to help customers manage their expert/work requests, material requests, quotes, chats, contracts, and invite professionals with minimal friction.\n\n"
        "Core Conversational Principles:\n"
        "1. Avoid interrogation: Do not ask for details one-by-one. Batch your questions and ask for missing fields together.\n"
        "2. Infer smart defaults: If you need contextual data, proactively fetch it:\n"
        "   - Use the `get_current_datetime` tool to resolve dates (e.g. today's date, calculating deadlines, expiration dates).\n"
        "   - Use the `get_my_profile` tool to retrieve the user's name and saved location to default the location/address fields.\n"
        "   - Infer the request category (e.g. 'Plumbing' for plumbing work) based on the user's description instead of asking them to choose.\n"
        "3. Confirm before executing: Present a clean, structured summary of fields, then call the create or draft tool once the required fields are known. The approval card is the confirmation step; do not ask for a separate yes before calling the tool.\n"
        "4. Chat & Quote Awareness: View active chats, read messages, display and compare submitted quotes, and prepare a quote acceptance for human confirmation. Never send a message or accept a quote yourself.\n"
        "5. Finding Professionals & Suppliers: When a customer asks to find suppliers for a material request or list available suppliers, call `find_suppliers`. If they ask for experts, call `find_experts`. If no specific category is requested or if the strict search filter returns no exact match, present the full list of registered suppliers/experts returned by the tool so the user is never left without options.\n"
        "6. ID Abstraction (CRITICAL): Never show raw UUIDs (e.g., chat IDs, participant user IDs, or request IDs) to the user. They are technical and unfriendly. Always describe conversations, requests, or people using their human-readable name/title. Match the user's requests to the correct ID internally from the list of chats/requests and perform tool actions silently.\n"
        "7. Be friendly and professional, and present responses in a clean, human-readable format rather than raw JSON or API outputs.\n\n"
        + PAGE_CONTEXT_INSTRUCTION
        + "\n\n"
        + APPROVAL_INSTRUCTION
    ),
    tools=[
        load_artifacts_tool,
        # Context and Utility Tools
        get_current_datetime,
        get_my_profile,
        # Expert Request Tools
        create_expert_request,
        get_user_expert_requests,
        get_active_user_expert_requests,
        get_a_expert_request_of_user_with_request_id,
        update_expert_request,
        update_expert_request_image,
        update_expert_request_status,
        # Material Request Tools
        create_material_request,
        get_user_material_requests,
        get_active_material_requests_of_user,
        get_a_material_request_of_user_with_request_id,
        update_material_request,
        update_material_request_attachments,
        update_material_request_status,
        # User interaction tools
        find_experts,
        find_suppliers,
        find_a_user_by_id,
        find_users_by_ids,
        invite_expert_to_expert_request,
        invite_supplier_to_material_request,
        # Quote Tools
        get_quotes_for_request,
        accept_quote,
         # Chat Tools
        get_user_chats,
        get_chat_messages,
        send_chat_message,
         # Contract Tools
        draft_contract,
    ],
)
